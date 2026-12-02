package netproxy

import (
	"fmt"
	"log"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
)

var (
	current     atomic.Pointer[url.URL]
	installOnce sync.Once
)

// Parse accepts "host:port", "http://host:port", "https://...", "socks5://...".
// It returns nil for an empty value.
func Parse(raw string) (*url.URL, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, nil
	}
	if !strings.Contains(raw, "://") {
		raw = "http://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil {
		return nil, err
	}
	switch strings.ToLower(u.Scheme) {
	case "http", "https", "socks5", "socks5h":
	default:
		return nil, fmt.Errorf("unsupported proxy scheme %q (use http, https, socks5, or socks5h)", u.Scheme)
	}
	if u.Hostname() == "" {
		return nil, fmt.Errorf("proxy URL is missing a host")
	}
	return u, nil
}

// Set stores the app-wide proxy and makes it live for new requests.
// An empty value disables the app proxy and falls back to the system proxy.
func Set(raw string) error {
	u, err := Parse(raw)
	if err != nil {
		return err
	}
	current.Store(u)

	// Install the proxy hook once; Func reads the atomic value, so later Set calls
	// only need to store the URL instead of rewriting a live transport.
	installOnce.Do(func() {
		if t, ok := http.DefaultTransport.(*http.Transport); ok {
			t.Proxy = Func
			return
		}
		log.Printf("netproxy: http.DefaultTransport is not *http.Transport; proxy will not apply to clients using it")
	})
	if t, ok := http.DefaultTransport.(*http.Transport); ok {
		t.CloseIdleConnections()
	}
	return nil
}

// Func is the http.Transport Proxy function used by the app's HTTP clients.
func Func(req *http.Request) (*url.URL, error) {
	if req != nil && isLoopback(req.URL.Hostname()) {
		return nil, nil
	}
	if u := current.Load(); u != nil {
		return u, nil
	}
	return http.ProxyFromEnvironment(req)
}

func isLoopback(host string) bool {
	if strings.EqualFold(host, "localhost") || strings.HasSuffix(strings.ToLower(host), ".localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}
