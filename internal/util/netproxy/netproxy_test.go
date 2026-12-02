package netproxy

import (
	"net/http"
	"net/url"
	"testing"
)

func TestParse(t *testing.T) {
	cases := []struct {
		in   string
		want string
		bad  bool
	}{
		{"", "", false},
		{"127.0.0.1:10808", "http://127.0.0.1:10808", false},
		{"socks5://127.0.0.1:1080", "socks5://127.0.0.1:1080", false},
		{"ftp://127.0.0.1:21", "", true},
		{"http://", "", true},
	}
	for _, c := range cases {
		u, err := Parse(c.in)
		if c.bad {
			if err == nil {
				t.Fatalf("Parse(%q) expected error", c.in)
			}
			continue
		}
		if err != nil {
			t.Fatalf("Parse(%q): %v", c.in, err)
		}
		got := ""
		if u != nil {
			got = u.String()
		}
		if got != c.want {
			t.Fatalf("Parse(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

func TestFuncBypassesLoopback(t *testing.T) {
	if err := Set("http://127.0.0.1:10808"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = Set("") })

	req := &http.Request{URL: &url.URL{Scheme: "http", Host: "127.0.0.1:50007"}}
	u, err := Func(req)
	if err != nil {
		t.Fatal(err)
	}
	if u != nil {
		t.Fatalf("loopback request should bypass proxy, got %v", u)
	}

	req = &http.Request{URL: &url.URL{Scheme: "https", Host: "graphql.anilist.co"}}
	u, err = Func(req)
	if err != nil {
		t.Fatal(err)
	}
	if u == nil || u.Host != "127.0.0.1:10808" {
		t.Fatalf("external request should use proxy, got %v", u)
	}
}
