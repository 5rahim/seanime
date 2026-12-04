package util

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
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

func TestImageProxyCleanupRemovesUnusedImages(t *testing.T) {
	dir := t.TempDir()
	proxy := &ImageProxy{CacheDir: dir}

	write := func(key string) {
		if err := os.WriteFile(filepath.Join(dir, key+".bin"), []byte("image"), 0644); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, key+".ct"), []byte("image/png"), 0644); err != nil {
			t.Fatal(err)
		}
	}
	write("old")
	write("new")

	old := time.Now().Add(-31 * 24 * time.Hour)
	for _, ext := range []string{".bin", ".ct"} {
		if err := os.Chtimes(filepath.Join(dir, "old"+ext), old, old); err != nil {
			t.Fatal(err)
		}
	}

	proxy.Cleanup(30 * 24 * time.Hour)

	for _, ext := range []string{".bin", ".ct"} {
		if _, err := os.Stat(filepath.Join(dir, "old"+ext)); !os.IsNotExist(err) {
			t.Fatalf("expected old%s to be removed", ext)
		}
		if _, err := os.Stat(filepath.Join(dir, "new"+ext)); err != nil {
			t.Fatalf("expected new%s to be kept: %v", ext, err)
		}
	}
}

func TestImageProxyReadCacheRefreshesModTime(t *testing.T) {
	dir := t.TempDir()
	proxy := &ImageProxy{CacheDir: dir}

	if err := os.WriteFile(filepath.Join(dir, "key.bin"), []byte("image"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "key.ct"), []byte("image/png"), 0644); err != nil {
		t.Fatal(err)
	}
	old := time.Now().Add(-2 * time.Hour)
	if err := os.Chtimes(filepath.Join(dir, "key.bin"), old, old); err != nil {
		t.Fatal(err)
	}

	if _, _, ok := proxy.readCache("key"); !ok {
		t.Fatal("expected cache hit")
	}

	info, err := os.Stat(filepath.Join(dir, "key.bin"))
	if err != nil {
		t.Fatal(err)
	}
	if time.Since(info.ModTime()) > time.Minute {
		t.Fatalf("expected mod time to be refreshed, got %s", info.ModTime())
	}
}

func TestResizeImageCoverCropsToRequestedSize(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 100, 50))
	for x := 0; x < 100; x++ {
		for y := 0; y < 50; y++ {
			src.Set(x, y, color.RGBA{uint8(x * 2), uint8(y * 4), 128, 255})
		}
	}

	var buf bytes.Buffer
	if err := png.Encode(&buf, src); err != nil {
		t.Fatal(err)
	}

	out, contentType, err := resizeImage(buf.Bytes(), ImageOptions{Width: 64, Height: 64})
	if err != nil {
		t.Fatal(err)
	}
	if contentType != "image/png" {
		t.Fatalf("unexpected content type %q", contentType)
	}

	resized, _, err := image.Decode(bytes.NewReader(out))
	if err != nil {
		t.Fatal(err)
	}
	if resized.Bounds().Dx() != 64 || resized.Bounds().Dy() != 64 {
		t.Fatalf("expected 64x64, got %dx%d", resized.Bounds().Dx(), resized.Bounds().Dy())
	}
}

func TestResizeImageDoesNotUpscale(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 10, 10))

	var buf bytes.Buffer
	if err := png.Encode(&buf, src); err != nil {
		t.Fatal(err)
	}

	out, _, err := resizeImage(buf.Bytes(), ImageOptions{Width: 64, Height: 64})
	if err != nil {
		t.Fatal(err)
	}
	if out != nil {
		t.Fatal("expected nil when the source is smaller than the target")
	}
}

func TestImageProxySkipsResizeWhenDisabled(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 100, 50))

	var buf bytes.Buffer
	if err := png.Encode(&buf, src); err != nil {
		t.Fatal(err)
	}

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(buf.Bytes())
	}))
	defer server.Close()

	proxy := &ImageProxy{
		CacheDir:      t.TempDir(),
		ResizeEnabled: func() bool { return false },
	}

	out, _, err := proxy.GetImageWithOptions(server.URL+"/image.png", nil, ImageOptions{Width: 64, Height: 64})
	if err != nil {
		t.Fatal(err)
	}

	decoded, _, err := image.Decode(bytes.NewReader(out))
	if err != nil {
		t.Fatal(err)
	}
	if decoded.Bounds().Dx() != 100 || decoded.Bounds().Dy() != 50 {
		t.Fatalf("expected original 100x50, got %dx%d", decoded.Bounds().Dx(), decoded.Bounds().Dy())
	}
}
