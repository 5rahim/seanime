package mkvparser

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"seanime/internal/util"
	httputil "seanime/internal/util/http"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestSendSubtitleEventSkipsEventsBeforeSeekTarget(t *testing.T) {
	subtitleCh := make(chan *SubtitleEvent, 1)
	event := &SubtitleEvent{StartTime: 1000, Duration: 2000}

	require.True(t, sendSubtitleEvent(context.Background(), subtitleCh, event, 4000))
	require.Empty(t, subtitleCh)
}

func TestSendSubtitleEventKeepsEventsSpanningSeekTarget(t *testing.T) {
	subtitleCh := make(chan *SubtitleEvent, 1)
	event := &SubtitleEvent{StartTime: 1000, Duration: 4000}

	require.True(t, sendSubtitleEvent(context.Background(), subtitleCh, event, 4000))
	require.Same(t, event, <-subtitleCh)
}

func buildTestSubtitledMKV(t *testing.T) []byte {
	t.Helper()
	ffmpegPath, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg not available")
	}

	dir := t.TempDir()
	assPath := filepath.Join(dir, "subs.ass")
	assContent := `[Script Info]
Title: Test
ScriptType: v4.00+
PlayResX: 320
PlayResY: 240

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,20,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,1,0,2,10,10,10,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.20,0:00:01.20,Default,,0,0,0,,Line One
Dialogue: 0,0:00:02.20,0:00:03.20,Default,,0,0,0,,Line Two
Dialogue: 0,0:00:04.20,0:00:05.20,Default,,0,0,0,,Line Three
Dialogue: 0,0:00:06.20,0:00:07.20,Default,,0,0,0,,Line Four
`
	require.NoError(t, os.WriteFile(assPath, []byte(assContent), 0o644))

	mkvPath := filepath.Join(dir, "sample.mkv")
	cmd := exec.Command(ffmpegPath,
		"-y",
		"-f", "lavfi", "-i", "color=c=black:s=160x120:r=10:d=8",
		"-i", assPath,
		"-c:v", "libx264", "-g", "10", "-crf", "35",
		"-c:s", "ass",
		"-cluster_time_limit", "1000",
		mkvPath,
	)
	out, err := cmd.CombinedOutput()
	require.NoError(t, err, "ffmpeg failed: %s", string(out))

	data, err := os.ReadFile(mkvPath)
	require.NoError(t, err)
	return data
}

func newRangeTestServer(t *testing.T, data []byte, rateLimitAtNonZero *atomic.Bool) (*httptest.Server, *atomic.Int64) {
	t.Helper()
	var getCount atomic.Int64
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodHead {
			w.Header().Set("Content-Length", strconv.Itoa(len(data)))
			w.WriteHeader(http.StatusOK)
			return
		}
		getCount.Add(1)
		start := int64(0)
		if rh := r.Header.Get("Range"); rh != "" {
			raw := strings.TrimSuffix(strings.TrimPrefix(rh, "bytes="), "-")
			parsed, err := strconv.ParseInt(raw, 10, 64)
			if err == nil {
				start = parsed
			}
		}
		if rateLimitAtNonZero != nil && rateLimitAtNonZero.Load() && start > 0 {
			w.Header().Set("Retry-After", "12")
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		if start >= int64(len(data)) {
			w.WriteHeader(http.StatusRequestedRangeNotSatisfiable)
			return
		}
		w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, len(data)-1, len(data)))
		w.Header().Set("Content-Length", strconv.Itoa(len(data)-int(start)))
		w.WriteHeader(http.StatusPartialContent)
		_, _ = w.Write(data[start:])
	}))
	return server, &getCount
}

func TestExtractSubtitlesVerifiedCueSingleHTTPRequest(t *testing.T) {
	t.Cleanup(httputil.ResetHostCooldowns)
	data := buildTestSubtitledMKV(t)
	server, getCount := newRangeTestServer(t, data, nil)
	defer server.Close()

	metaReader, err := httputil.NewLazyHttpReadSeekerFromURLWithHeaders(server.URL+"/video.mkv", nil)
	require.NoError(t, err)
	metaReader.WithSize(int64(len(data)))
	parser := NewMetadataParser(metaReader, util.NewLogger())
	meta := parser.GetMetadata(context.Background())
	require.NoError(t, meta.Error)
	require.NotEmpty(t, meta.Cues)
	_ = metaReader.Close()

	cuePos := int64(meta.Cues[len(meta.Cues)/2].Position)
	require.Greater(t, cuePos, int64(0))

	getCount.Store(0)
	seekReader, err := httputil.NewLazyHttpReadSeekerFromURLWithHeaders(server.URL+"/video.mkv", nil)
	require.NoError(t, err)
	seekReader.WithSize(int64(len(data)))

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	subCh, errCh, _ := parser.ExtractSubtitles(ctx, seekReader, cuePos, 0, 0)
	var events []*SubtitleEvent
	var extractErr error
	for subCh != nil || errCh != nil {
		select {
		case ev, ok := <-subCh:
			if !ok {
				subCh = nil
				continue
			}
			if ev != nil {
				events = append(events, ev)
			}
		case e, ok := <-errCh:
			if !ok {
				errCh = nil
				continue
			}
			extractErr = e
		}
	}
	_ = seekReader.Close()

	require.NoError(t, extractErr)
	require.NotEmpty(t, events)
	require.Equal(t, int64(1), getCount.Load(), "verified cue seek should issue a single HTTP request")
}

func TestExtractSubtitlesCueLessFallbackFindsCluster(t *testing.T) {
	t.Cleanup(httputil.ResetHostCooldowns)
	data := buildTestSubtitledMKV(t)
	server, _ := newRangeTestServer(t, data, nil)
	defer server.Close()

	metaReader, err := httputil.NewLazyHttpReadSeekerFromURLWithHeaders(server.URL+"/video.mkv", nil)
	require.NoError(t, err)
	metaReader.WithSize(int64(len(data)))
	parser := NewMetadataParser(metaReader, util.NewLogger())
	meta := parser.GetMetadata(context.Background())
	require.NoError(t, meta.Error)
	require.NotEmpty(t, meta.Cues)
	_ = metaReader.Close()

	// Offset slightly past the cluster header forces backoff search to locate it.
	offset := int64(meta.Cues[len(meta.Cues)/2].Position) + 32
	seekReader, err := httputil.NewLazyHttpReadSeekerFromURLWithHeaders(server.URL+"/video.mkv", nil)
	require.NoError(t, err)
	seekReader.WithSize(int64(len(data)))

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	subCh, errCh, _ := parser.ExtractSubtitles(ctx, seekReader, offset, 256, 0)
	var events []*SubtitleEvent
	var extractErr error
	for subCh != nil || errCh != nil {
		select {
		case ev, ok := <-subCh:
			if !ok {
				subCh = nil
				continue
			}
			if ev != nil {
				events = append(events, ev)
			}
		case e, ok := <-errCh:
			if !ok {
				errCh = nil
				continue
			}
			extractErr = e
		}
	}
	_ = seekReader.Close()

	require.NoError(t, extractErr)
	require.NotEmpty(t, events)
}

func TestExtractSubtitlesPropagatesHTTP429(t *testing.T) {
	t.Cleanup(httputil.ResetHostCooldowns)
	data := buildTestSubtitledMKV(t)
	var rateLimit atomic.Bool
	server, getCount := newRangeTestServer(t, data, &rateLimit)
	defer server.Close()

	metaReader, err := httputil.NewLazyHttpReadSeekerFromURLWithHeaders(server.URL+"/video.mkv", nil)
	require.NoError(t, err)
	metaReader.WithSize(int64(len(data)))
	parser := NewMetadataParser(metaReader, util.NewLogger())
	meta := parser.GetMetadata(context.Background())
	require.NoError(t, meta.Error)
	require.NotEmpty(t, meta.Cues)
	_ = metaReader.Close()

	cuePos := int64(meta.Cues[len(meta.Cues)/2].Position)
	rateLimit.Store(true)
	getCount.Store(0)

	seekReader, err := httputil.NewLazyHttpReadSeekerFromURLWithHeaders(server.URL+"/video.mkv", nil)
	require.NoError(t, err)
	seekReader.WithSize(int64(len(data)))

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	subCh, errCh, _ := parser.ExtractSubtitles(ctx, seekReader, cuePos, 0, 0)
	var extractErr error
	for subCh != nil || errCh != nil {
		select {
		case _, ok := <-subCh:
			if !ok {
				subCh = nil
			}
		case e, ok := <-errCh:
			if !ok {
				errCh = nil
				continue
			}
			extractErr = e
		}
	}
	_ = seekReader.Close()

	require.Error(t, extractErr)
	require.True(t, httputil.IsRateLimited(extractErr))
	require.Equal(t, int64(1), getCount.Load())
}
