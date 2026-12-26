package httputil

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	defaultRateLimitCooldown = 60 * time.Second
	minRateLimitCooldown     = 1 * time.Second
	maxRateLimitCooldown     = 10 * time.Minute
)

// HTTPStatusError is returned when an upstream HTTP endpoint responds with an unexpected status.
type HTTPStatusError struct {
	StatusCode int
	RetryAfter time.Duration
	URL        string
}

func (e *HTTPStatusError) Error() string {
	if e.StatusCode == http.StatusTooManyRequests && e.RetryAfter > 0 {
		return fmt.Sprintf("http %d rate limited (retry after %s)", e.StatusCode, e.RetryAfter.Round(time.Second))
	}
	return fmt.Sprintf("http status %d", e.StatusCode)
}

// IsRateLimited reports whether err represents an HTTP 429 rate-limit failure.
func IsRateLimited(err error) bool {
	var statusErr *HTTPStatusError
	return errors.As(err, &statusErr) && statusErr.StatusCode == http.StatusTooManyRequests
}

// RetryAfterFromError extracts the retry-after duration from an HTTPStatusError if present.
func RetryAfterFromError(err error) time.Duration {
	var statusErr *HTTPStatusError
	if errors.As(err, &statusErr) {
		return statusErr.RetryAfter
	}
	return 0
}

type hostCooldownStore struct {
	mu    sync.Mutex
	until map[string]time.Time
}

var sharedHostCooldowns = &hostCooldownStore{
	until: make(map[string]time.Time),
}

func cooldownHostKey(rawURL string) string {
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return ""
	}
	return strings.ToLower(parsed.Host)
}

func parseRetryAfter(h http.Header, now time.Time) time.Duration {
	if h == nil {
		return defaultRateLimitCooldown
	}

	retryAfter := strings.TrimSpace(h.Get("Retry-After"))
	if retryAfter != "" {
		if secs, err := strconv.Atoi(retryAfter); err == nil {
			return clampCooldown(time.Duration(secs) * time.Second)
		}
		if t, err := http.ParseTime(retryAfter); err == nil {
			return clampCooldown(t.Sub(now))
		}
	}

	if reset := strings.TrimSpace(h.Get("X-RateLimit-Reset")); reset != "" {
		if epoch, err := strconv.ParseInt(reset, 10, 64); err == nil && epoch > 0 {
			return clampCooldown(time.Unix(epoch, 0).Sub(now))
		}
	}

	return defaultRateLimitCooldown
}

func clampCooldown(d time.Duration) time.Duration {
	if d < minRateLimitCooldown {
		return minRateLimitCooldown
	}
	if d > maxRateLimitCooldown {
		return maxRateLimitCooldown
	}
	return d
}

// CheckHostCooldown returns an HTTP 429 HTTPStatusError if the target host is currently rate-limited.
func CheckHostCooldown(rawURL string) error {
	host := cooldownHostKey(rawURL)
	if host == "" {
		return nil
	}

	now := time.Now()
	sharedHostCooldowns.mu.Lock()
	deadline, ok := sharedHostCooldowns.until[host]
	if ok && !now.Before(deadline) {
		delete(sharedHostCooldowns.until, host)
		ok = false
	}
	sharedHostCooldowns.mu.Unlock()

	if !ok {
		return nil
	}

	return &HTTPStatusError{
		StatusCode: http.StatusTooManyRequests,
		RetryAfter: deadline.Sub(now),
		URL:        rawURL,
	}
}

// RecordRateLimit stores a per-host cooldown window parsed from response headers.
func RecordRateLimit(rawURL string, h http.Header) time.Duration {
	now := time.Now()
	d := parseRetryAfter(h, now)
	host := cooldownHostKey(rawURL)
	if host == "" {
		return d
	}

	deadline := now.Add(d)
	sharedHostCooldowns.mu.Lock()
	if existing, ok := sharedHostCooldowns.until[host]; !ok || deadline.After(existing) {
		sharedHostCooldowns.until[host] = deadline
	}
	sharedHostCooldowns.mu.Unlock()
	return d
}

// ResetHostCooldowns clears all host rate-limit cooldowns. Intended for tests.
func ResetHostCooldowns() {
	sharedHostCooldowns.mu.Lock()
	sharedHostCooldowns.until = make(map[string]time.Time)
	sharedHostCooldowns.mu.Unlock()
}
