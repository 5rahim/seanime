package httputil

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestHttpReadSeekerHandles429AtZeroAndNonZeroOffsets(t *testing.T) {
	t.Cleanup(ResetHostCooldowns)

	var hits atomic.Int64
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		w.Header().Set("Retry-After", "45")
		w.WriteHeader(http.StatusTooManyRequests)
		_, _ = w.Write([]byte("rate limited"))
	}))
	defer server.Close()

	// Offset 0 must not treat a 429 body as media bytes.
	rsZero, err := NewLazyHttpReadSeekerFromURLWithHeaders(server.URL+"/video.mkv", nil)
	require.NoError(t, err)
	defer rsZero.Close()

	buf := make([]byte, 8)
	_, err = rsZero.Read(buf)
	require.Error(t, err)
	require.True(t, IsRateLimited(err))
	require.Equal(t, 45*time.Second, RetryAfterFromError(err))

	// Cooldown prevents hitting the host again for a second reader at a nonzero offset.
	rsSeek, err := NewLazyHttpReadSeekerFromURLWithHeaders(server.URL+"/video.mkv", nil)
	require.NoError(t, err)
	defer rsSeek.Close()
	_, err = rsSeek.Seek(128, io.SeekStart)
	require.NoError(t, err)
	_, err = rsSeek.Read(buf)
	require.Error(t, err)
	require.True(t, IsRateLimited(err))
	require.Equal(t, int64(1), hits.Load())

	// After clearing cooldown, a nonzero offset 429 also surfaces as rate-limited rather than unsupported range.
	ResetHostCooldowns()
	rsNonZero, err := NewLazyHttpReadSeekerFromURLWithHeaders(server.URL+"/video.mkv", nil)
	require.NoError(t, err)
	defer rsNonZero.Close()
	_, err = rsNonZero.Seek(256, io.SeekStart)
	require.NoError(t, err)
	_, err = rsNonZero.Read(buf)
	require.Error(t, err)
	require.True(t, IsRateLimited(err))
	require.Equal(t, int64(2), hits.Load())
}

func TestHttpReadSeekerBackBufferAbsorbsRewind(t *testing.T) {
	t.Cleanup(ResetHostCooldowns)

	payload := bytes.Repeat([]byte("0123456789abcdef"), 8192) // 128 KiB
	var requests atomic.Int64

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		start := int64(0)
		if rh := r.Header.Get("Range"); rh != "" {
			raw := strings.TrimSuffix(strings.TrimPrefix(rh, "bytes="), "-")
			parsed, err := strconv.ParseInt(raw, 10, 64)
			require.NoError(t, err)
			start = parsed
		}
		w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, len(payload)-1, len(payload)))
		w.Header().Set("Content-Length", strconv.Itoa(len(payload)-int(start)))
		w.WriteHeader(http.StatusPartialContent)
		_, _ = w.Write(payload[start:])
	}))
	defer server.Close()

	rs, err := NewLazyHttpReadSeekerFromURLWithHeaders(server.URL+"/video.mkv", nil)
	require.NoError(t, err)
	defer rs.Close()

	const baseOffset = 4096
	_, err = rs.Seek(baseOffset, io.SeekStart)
	require.NoError(t, err)

	// Peek 12 bytes as an EBML/Cluster probe does, then rewind back to baseOffset.
	peek := make([]byte, 12)
	_, err = io.ReadFull(rs, peek)
	require.NoError(t, err)
	require.Equal(t, payload[baseOffset:baseOffset+12], peek)

	pos, err := rs.Seek(baseOffset, io.SeekStart)
	require.NoError(t, err)
	require.Equal(t, int64(baseOffset), pos)

	// Continue reading past the back-buffer boundary on the exact same HTTP response.
	cont := make([]byte, 1024)
	_, err = io.ReadFull(rs, cont)
	require.NoError(t, err)
	require.Equal(t, payload[baseOffset:baseOffset+1024], cont)

	require.Equal(t, int64(1), requests.Load())
}

func TestHttpReadSeekerForwardSkipReusesResponse(t *testing.T) {
	t.Cleanup(ResetHostCooldowns)

	payload := bytes.Repeat([]byte("abcdefgh"), 16384) // 128 KiB
	var requests atomic.Int64

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		w.Header().Set("Content-Range", fmt.Sprintf("bytes 0-%d/%d", len(payload)-1, len(payload)))
		w.WriteHeader(http.StatusPartialContent)
		_, _ = w.Write(payload)
	}))
	defer server.Close()

	rs, err := NewLazyHttpReadSeekerFromURLWithHeaders(server.URL+"/video.mkv", nil)
	require.NoError(t, err)
	defer rs.Close()

	head := make([]byte, 16)
	_, err = io.ReadFull(rs, head)
	require.NoError(t, err)
	require.Equal(t, payload[:16], head)

	// Rewind inside back-buffer, then skip forward beyond pending in the same response.
	_, err = rs.Seek(4, io.SeekStart)
	require.NoError(t, err)
	_, err = rs.Seek(32*1024, io.SeekStart)
	require.NoError(t, err)

	tail := make([]byte, 16)
	_, err = io.ReadFull(rs, tail)
	require.NoError(t, err)
	require.Equal(t, payload[32*1024:32*1024+16], tail)

	require.Equal(t, int64(1), requests.Load())
}

func TestHttpReadSeekerContextCancelsInFlightRead(t *testing.T) {
	t.Cleanup(ResetHostCooldowns)

	started := make(chan struct{}, 1)
	released := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		if f, ok := w.(http.Flusher); ok {
			f.Flush()
		}
		select {
		case started <- struct{}{}:
		default:
		}
		<-r.Context().Done()
		close(released)
	}))
	defer server.Close()

	ctx, cancel := context.WithCancel(context.Background())
	rs, err := NewLazyHttpReadSeekerFromURLWithHeaders(server.URL+"/video.mkv", nil)
	require.NoError(t, err)
	rs.WithContext(ctx)
	defer rs.Close()

	errCh := make(chan error, 1)
	go func() {
		buf := make([]byte, 16)
		_, rErr := rs.Read(buf)
		errCh <- rErr
	}()

	<-started
	cancel()

	select {
	case rErr := <-errCh:
		require.Error(t, rErr)
	case <-time.After(2 * time.Second):
		t.Fatal("expected canceled context to unblock Read")
	}

	select {
	case <-released:
	case <-time.After(2 * time.Second):
		t.Fatal("expected upstream request context to cancel")
	}
}
