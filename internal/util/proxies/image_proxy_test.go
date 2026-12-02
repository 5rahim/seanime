package util

import (
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func TestImageProxyCachesResponse(t *testing.T) {
	var hits int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&hits, 1)
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write([]byte("image-bytes"))
	}))
	defer server.Close()

	proxy := &ImageProxy{CacheDir: t.TempDir()}
	for i := 0; i < 2; i++ {
		data, contentType, err := proxy.GetImage(server.URL+"/image.png", nil)
		if err != nil {
			t.Fatal(err)
		}
		if string(data) != "image-bytes" {
			t.Fatalf("unexpected body %q", data)
		}
		if contentType != "image/png" {
			t.Fatalf("unexpected content type %q", contentType)
		}
	}

	if got := atomic.LoadInt32(&hits); got != 1 {
		t.Fatalf("expected 1 upstream request, got %d", got)
	}
}
