package httputil

// Original source: https://github.com/jfbus/httprs/tree/master

/*
Package httprs provides a ReadSeeker for http.Response.Body.

Usage :

	resp, err := http.Get(url)
	rs := httprs.NewHttpReadSeeker(resp)
	defer rs.Close()
	io.ReadFull(rs, buf) // reads the first bytes from the response body
	rs.SeekToSlow(1024, 0) // moves the position, but does no range request
	io.ReadFull(rs, buf) // does a range request and reads from the response body

If you want to use a specific http.Client for additional range requests :

	rs := httprs.NewHttpReadSeeker(resp, client)
*/

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"seanime/internal/util/limiter"
	"strconv"
	"strings"
	"sync"
)

const backBufferSize = 64 * 1024

// HttpReadSeeker implements io.ReadSeeker for HTTP responses
// It allows seeking within an HTTP response by using HTTP Range requests
type HttpReadSeeker struct {
	url          string          // The URL of the resource
	client       *http.Client    // HTTP client to use for requests
	ctx          context.Context // Optional request context
	resp         *http.Response  // Current response
	headers      http.Header     // Headers to apply to follow-up requests
	offset       int64           // Current offset in the resource
	size         int64           // Size of the resource, -1 if unknown
	history      []byte          // Rolling back-buffer of recently read bytes
	historyStart int64           // Stream offset corresponding to history[0]
	pending      []byte          // Slice into history replayed before reading from resp.Body
	mu           sync.Mutex      // Mutex for thread safety
	rateLimiter  *limiter.Limiter
}

// NewHttpReadSeeker creates a new HttpReadSeeker from an http.Response
func NewHttpReadSeeker(resp *http.Response) *HttpReadSeeker {
	url := ""
	headers := http.Header{}
	if resp.Request != nil {
		url = resp.Request.URL.String()
		headers = resp.Request.Header.Clone()
	}

	size := int64(-1)
	if resp.ContentLength > 0 {
		size = resp.ContentLength
	}

	return &HttpReadSeeker{
		url:     url,
		client:  http.DefaultClient,
		resp:    resp,
		headers: headers,
		offset:  0,
		size:    size,
	}
}

func NewHttpReadSeekerFromURL(url string) (*HttpReadSeeker, error) {
	return NewHttpReadSeekerFromURLWithHeaders(url, nil)
}

func overrideHeaders(dst http.Header, src http.Header) {
	if len(src) == 0 {
		return
	}

	for key, values := range src {
		dst.Del(key)
		for _, value := range values {
			dst.Add(key, value)
		}
	}
}

func NewHttpReadSeekerFromURLWithHeaders(url string, headers http.Header) (*HttpReadSeeker, error) {
	if err := CheckHostCooldown(url); err != nil {
		return nil, err
	}

	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("httprs: failed to create request for URL %s: %w", url, err)
	}
	overrideHeaders(req.Header, headers)

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("httprs: failed to get URL %s: %w", url, err)
	}

	if resp.StatusCode == http.StatusTooManyRequests {
		retryAfter := RecordRateLimit(url, resp.Header)
		_ = resp.Body.Close()
		return nil, &HTTPStatusError{
			StatusCode: http.StatusTooManyRequests,
			RetryAfter: retryAfter,
			URL:        url,
		}
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_ = resp.Body.Close()
		return nil, &HTTPStatusError{
			StatusCode: resp.StatusCode,
			URL:        url,
		}
	}

	return NewHttpReadSeeker(resp), nil
}

// NewLazyHttpReadSeekerFromURLWithHeaders creates an HTTP read seeker without opening the response.
// The first read uses the current offset, so callers can seek before issuing a range request.
func NewLazyHttpReadSeekerFromURLWithHeaders(url string, headers http.Header) (*HttpReadSeeker, error) {
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("httprs: failed to create request for URL %s: %w", url, err)
	}

	return &HttpReadSeeker{
		url:     req.URL.String(),
		client:  http.DefaultClient,
		headers: headers.Clone(),
		size:    -1,
	}, nil
}

func (hrs *HttpReadSeeker) reqCtx() context.Context {
	if hrs.ctx != nil {
		return hrs.ctx
	}
	return context.Background()
}

func (hrs *HttpReadSeeker) appendHistory(chunk []byte) {
	if len(chunk) == 0 {
		return
	}
	if len(chunk) >= backBufferSize {
		tail := chunk[len(chunk)-backBufferSize:]
		if cap(hrs.history) < backBufferSize {
			hrs.history = make([]byte, backBufferSize)
		} else {
			hrs.history = hrs.history[:backBufferSize]
		}
		copy(hrs.history, tail)
		hrs.historyStart = hrs.offset - int64(backBufferSize)
		return
	}
	if len(hrs.history) == 0 {
		hrs.historyStart = hrs.offset - int64(len(chunk))
	}
	hrs.history = append(hrs.history, chunk...)
	if overflow := len(hrs.history) - backBufferSize; overflow > 0 {
		copy(hrs.history, hrs.history[overflow:])
		hrs.history = hrs.history[:backBufferSize]
		hrs.historyStart += int64(overflow)
	}
}

// Read implements io.Reader
func (hrs *HttpReadSeeker) Read(p []byte) (n int, err error) {
	hrs.mu.Lock()
	defer hrs.mu.Unlock()

	if len(hrs.pending) > 0 {
		n = copy(p, hrs.pending)
		hrs.pending = hrs.pending[n:]
		if len(hrs.pending) == 0 {
			hrs.pending = nil
		}
		hrs.offset += int64(n)
		return n, nil
	}

	if hrs.resp == nil {
		if err := hrs.makeRangeRequest(); err != nil {
			return 0, err
		}
	}

	n, err = hrs.resp.Body.Read(p)
	if n > 0 {
		hrs.offset += int64(n)
		hrs.appendHistory(p[:n])
	}

	return n, err
}

// Seek implements io.Seeker
func (hrs *HttpReadSeeker) Seek(offset int64, whence int) (int64, error) {
	hrs.mu.Lock()
	defer hrs.mu.Unlock()

	var newOffset int64

	switch whence {
	case io.SeekStart:
		newOffset = offset
	case io.SeekCurrent:
		newOffset = hrs.offset + offset
	case io.SeekEnd:
		if hrs.size < 0 {
			if err := hrs.determineSize(); err != nil {
				return hrs.offset, err
			}
		}
		newOffset = hrs.size + offset
	default:
		return hrs.offset, fmt.Errorf("httprs: invalid whence %d", whence)
	}

	if newOffset < 0 {
		return hrs.offset, fmt.Errorf("httprs: negative position")
	}

	if newOffset == hrs.offset {
		return hrs.offset, nil
	}

	if hrs.resp != nil {
		historyEnd := hrs.historyStart + int64(len(hrs.history))
		if len(hrs.history) > 0 && newOffset >= hrs.historyStart && newOffset <= historyEnd {
			if newOffset == historyEnd {
				hrs.pending = nil
			} else {
				hrs.pending = hrs.history[newOffset-hrs.historyStart:]
			}
			hrs.offset = newOffset
			return hrs.offset, nil
		}

		streamPos := hrs.offset + int64(len(hrs.pending))
		if newOffset >= streamPos {
			diff := newOffset - streamPos
			const maxSkipBytes = 1024 * 1024
			if diff <= maxSkipBytes {
				hrs.pending = nil
				discarded, err := io.CopyN(io.Discard, hrs.resp.Body, diff)
				if err == nil && discarded == diff {
					hrs.offset = newOffset
					hrs.history = hrs.history[:0]
					hrs.historyStart = newOffset
					return hrs.offset, nil
				}
			}
		}

		_ = hrs.resp.Body.Close()
		hrs.resp = nil
	}

	hrs.offset = newOffset
	hrs.pending = nil
	hrs.history = hrs.history[:0]
	hrs.historyStart = newOffset

	return hrs.offset, nil
}

// Close closes the underlying response body
func (hrs *HttpReadSeeker) Close() error {
	hrs.mu.Lock()
	defer hrs.mu.Unlock()

	hrs.pending = nil
	hrs.history = nil

	if hrs.resp != nil {
		err := hrs.resp.Body.Close()
		hrs.resp = nil
		return err
	}

	return nil
}

// makeRangeRequest makes a new HTTP request with the Range header
func (hrs *HttpReadSeeker) makeRangeRequest() error {
	if err := hrs.reqCtx().Err(); err != nil {
		return err
	}
	if err := CheckHostCooldown(hrs.url); err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(hrs.reqCtx(), http.MethodGet, hrs.url, nil)
	if err != nil {
		return err
	}

	overrideHeaders(req.Header, hrs.headers)
	req.Header.Set("Range", fmt.Sprintf("bytes=%d-", hrs.offset))

	resp, err := hrs.client.Do(req)
	if err != nil {
		return err
	}

	if resp.StatusCode == http.StatusTooManyRequests {
		retryAfter := RecordRateLimit(hrs.url, resp.Header)
		_ = resp.Body.Close()
		return &HTTPStatusError{
			StatusCode: http.StatusTooManyRequests,
			RetryAfter: retryAfter,
			URL:        hrs.url,
		}
	}

	if hrs.offset > 0 && resp.StatusCode != http.StatusPartialContent {
		_ = resp.Body.Close()
		if resp.StatusCode == http.StatusOK {
			return fmt.Errorf("httprs: server does not support range requests")
		}
		return &HTTPStatusError{
			StatusCode: resp.StatusCode,
			URL:        hrs.url,
		}
	}

	if hrs.offset == 0 && resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusPartialContent {
		_ = resp.Body.Close()
		return &HTTPStatusError{
			StatusCode: resp.StatusCode,
			URL:        hrs.url,
		}
	}

	if hrs.resp != nil {
		_ = hrs.resp.Body.Close()
	}
	hrs.resp = resp
	hrs.pending = nil
	hrs.history = hrs.history[:0]
	hrs.historyStart = hrs.offset

	if contentRange := resp.Header.Get("Content-Range"); contentRange != "" {
		parts := strings.Split(contentRange, "/")
		if len(parts) > 1 && parts[1] != "*" {
			if size, err := strconv.ParseInt(parts[1], 10, 64); err == nil {
				hrs.size = size
			}
		}
	} else if resp.ContentLength > 0 {
		hrs.size = hrs.offset + resp.ContentLength
	}

	return nil
}

// determineSize makes a HEAD request to determine the size of the resource
func (hrs *HttpReadSeeker) determineSize() error {
	if err := hrs.reqCtx().Err(); err != nil {
		return err
	}
	if err := CheckHostCooldown(hrs.url); err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(hrs.reqCtx(), http.MethodHead, hrs.url, nil)
	if err != nil {
		return err
	}
	overrideHeaders(req.Header, hrs.headers)

	resp, err := hrs.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusTooManyRequests {
		retryAfter := RecordRateLimit(hrs.url, resp.Header)
		return &HTTPStatusError{
			StatusCode: http.StatusTooManyRequests,
			RetryAfter: retryAfter,
			URL:        hrs.url,
		}
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return &HTTPStatusError{
			StatusCode: resp.StatusCode,
			URL:        hrs.url,
		}
	}

	if resp.ContentLength > 0 {
		hrs.size = resp.ContentLength
	} else {
		return fmt.Errorf("httprs: unable to determine resource size")
	}

	return nil
}

// ReadAt implements io.ReaderAt
func (hrs *HttpReadSeeker) ReadAt(p []byte, off int64) (n int, err error) {
	// Save current offset
	currentOffset := hrs.offset

	// SeekToSlow to the requested offset
	if _, err := hrs.Seek(off, io.SeekStart); err != nil {
		return 0, err
	}

	// Read the data
	n, err = hrs.Read(p)

	// Restore the original offset
	if _, seekErr := hrs.Seek(currentOffset, io.SeekStart); seekErr != nil {
		// If we can't restore the offset, return that error instead
		if err == nil {
			err = seekErr
		}
	}

	return n, err
}

// Size returns the size of the resource, or -1 if unknown
func (hrs *HttpReadSeeker) Size() int64 {
	hrs.mu.Lock()
	defer hrs.mu.Unlock()

	if hrs.size < 0 {
		// Try to determine the size
		_ = hrs.determineSize()
	}

	return hrs.size
}

// WithClient returns a new HttpReadSeeker with the specified client
func (hrs *HttpReadSeeker) WithClient(client *http.Client) *HttpReadSeeker {
	hrs.mu.Lock()
	defer hrs.mu.Unlock()

	hrs.client = client
	return hrs
}

func (hrs *HttpReadSeeker) WithRateLimiter(rl *limiter.Limiter) *HttpReadSeeker {
	hrs.mu.Lock()
	defer hrs.mu.Unlock()

	hrs.rateLimiter = rl
	return hrs
}

// WithContext binds a context to subsequent HTTP requests made by this seeker.
func (hrs *HttpReadSeeker) WithContext(ctx context.Context) *HttpReadSeeker {
	hrs.mu.Lock()
	defer hrs.mu.Unlock()

	hrs.ctx = ctx
	return hrs
}

// WithSize sets the known resource size so SeekEnd avoids a HEAD request.
func (hrs *HttpReadSeeker) WithSize(size int64) *HttpReadSeeker {
	hrs.mu.Lock()
	defer hrs.mu.Unlock()

	if size > 0 {
		hrs.size = size
	}
	return hrs
}
