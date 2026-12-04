package util

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"image"
	_ "image/gif"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"seanime/internal/security"
	"seanime/internal/util"
	"seanime/internal/util/netproxy"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/disintegration/imaging"
	"github.com/imroc/req/v3"
	"github.com/labstack/echo/v4"
	_ "golang.org/x/image/webp"
)

type ImageProxy struct {
	CacheDir string
	// ResizeEnabled reports whether resizing is enabled. Nil disables resizing.
	ResizeEnabled func() bool
}

func (ip *ImageProxy) resizeEnabled() bool {
	return ip.ResizeEnabled != nil && ip.ResizeEnabled()
}

type ImageOptions struct {
	Width  int
	Height int
}

const (
	maxCachedImageSize        = 20 << 20
	ImageCacheMaxAge          = 30 * 24 * time.Hour
	imageCacheCleanupInterval = 24 * time.Hour
)

func (ip *ImageProxy) cacheKey(url string, headers map[string]string, opts ImageOptions) string {
	keys := make([]string, 0, len(headers))
	for key := range headers {
		keys = append(keys, key)
	}
	sort.Strings(keys)

	h := sha256.New()
	_, _ = h.Write([]byte(url))
	_, _ = h.Write([]byte{0})
	_, _ = h.Write([]byte(strconv.Itoa(opts.Width)))
	_, _ = h.Write([]byte{0})
	_, _ = h.Write([]byte(strconv.Itoa(opts.Height)))
	for _, key := range keys {
		_, _ = h.Write([]byte{0})
		_, _ = h.Write([]byte(key))
		_, _ = h.Write([]byte{0})
		_, _ = h.Write([]byte(headers[key]))
	}
	return hex.EncodeToString(h.Sum(nil))
}

func (ip *ImageProxy) readCache(key string) ([]byte, string, bool) {
	if ip.CacheDir == "" {
		return nil, "", false
	}
	binPath := filepath.Join(ip.CacheDir, key+".bin")
	data, err := os.ReadFile(binPath)
	if err != nil {
		return nil, "", false
	}
	contentType, err := os.ReadFile(filepath.Join(ip.CacheDir, key+".ct"))
	if err != nil {
		return nil, "", false
	}
	// Mark the image as used so cleanup keeps recently read images
	now := time.Now()
	_ = os.Chtimes(binPath, now, now)
	return data, string(contentType), true
}

// Cleanup removes cached images that have not been read for longer than maxAge.
func (ip *ImageProxy) Cleanup(maxAge time.Duration) {
	if ip.CacheDir == "" || maxAge <= 0 {
		return
	}
	entries, err := os.ReadDir(ip.CacheDir)
	if err != nil {
		return
	}
	cutoff := time.Now().Add(-maxAge)
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".bin") {
			continue
		}
		info, err := entry.Info()
		if err != nil || !info.ModTime().Before(cutoff) {
			continue
		}
		base := strings.TrimSuffix(entry.Name(), ".bin")
		_ = os.Remove(filepath.Join(ip.CacheDir, entry.Name()))
		_ = os.Remove(filepath.Join(ip.CacheDir, base+".ct"))
	}
}

// StartCleanup removes stale cached images on startup and periodically afterwards.
func (ip *ImageProxy) StartCleanup() {
	if ip.CacheDir == "" {
		return
	}
	go func() {
		ip.Cleanup(ImageCacheMaxAge)
		ticker := time.NewTicker(imageCacheCleanupInterval)
		defer ticker.Stop()
		for range ticker.C {
			ip.Cleanup(ImageCacheMaxAge)
		}
	}()
}

func (ip *ImageProxy) writeCache(key string, data []byte, contentType string) {
	if ip.CacheDir == "" || len(data) > maxCachedImageSize {
		return
	}
	if err := os.MkdirAll(ip.CacheDir, 0755); err != nil {
		return
	}
	if err := writeCacheFile(ip.CacheDir, key+".ct", []byte(contentType)); err != nil {
		return
	}
	_ = writeCacheFile(ip.CacheDir, key+".bin", data)
}

func writeCacheFile(dir, name string, data []byte) error {
	file, err := os.CreateTemp(dir, name+".*")
	if err != nil {
		return err
	}
	tmp := file.Name()
	if _, err := file.Write(data); err != nil {
		_ = file.Close()
		_ = os.Remove(tmp)
		return err
	}
	if err := file.Close(); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, filepath.Join(dir, name))
}

func (ip *ImageProxy) GetImage(url string, headers map[string]string) ([]byte, string, error) {
	return ip.GetImageWithOptions(url, headers, ImageOptions{})
}

func (ip *ImageProxy) GetImageWithOptions(url string, headers map[string]string, opts ImageOptions) ([]byte, string, error) {
	if !ip.resizeEnabled() {
		// Ignore requested dimensions so the original image is shared from cache.
		opts = ImageOptions{}
	}
	key := ip.cacheKey(url, headers, opts)
	if data, contentType, ok := ip.readCache(key); ok {
		return data, contentType, nil
	}

	request := req.C().SetProxy(netproxy.Func).DisableAutoReadResponse().NewRequest()

	for key, value := range headers {
		request.SetHeader(key, value)
	}

	resp, err := request.Get(url)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, "", err
	}

	contentType := resp.Header.Get(echo.HeaderContentType)
	if resp.StatusCode == http.StatusOK {
		if opts.Width > 0 || opts.Height > 0 {
			if resized, resizedType, resizeErr := resizeImage(body, opts); resizeErr == nil && resized != nil {
				body = resized
				if resizedType != "" {
					contentType = resizedType
				}
			}
		}
		ip.writeCache(key, body, contentType)
	}

	return body, contentType, nil
}

func resizeImage(data []byte, opts ImageOptions) ([]byte, string, error) {
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, "", err
	}

	// Keep animated GIFs untouched.
	if format == "gif" {
		return nil, "", nil
	}

	// Guard against decompression bombs from untrusted remote images.
	if int64(cfg.Width)*int64(cfg.Height) > 50_000_000 {
		return nil, "", nil
	}

	width, height := opts.Width, opts.Height
	if width <= 0 && height <= 0 {
		return nil, "", nil
	}
	if width <= 0 {
		width = height * cfg.Width / cfg.Height
	}
	if height <= 0 {
		height = width * cfg.Height / cfg.Width
	}
	if width <= 0 || height <= 0 {
		return nil, "", nil
	}

	// Do not upscale.
	if cfg.Width <= width && cfg.Height <= height {
		return nil, "", nil
	}

	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, "", err
	}

	// Cover: scale so both dimensions fill the target, then crop the center.
	scaled := imaging.Fill(src, width, height, imaging.Center, imaging.Lanczos)

	var buf bytes.Buffer
	if format == "jpeg" {
		if err := jpeg.Encode(&buf, scaled, &jpeg.Options{Quality: 90}); err != nil {
			return nil, "", err
		}
		return buf.Bytes(), "image/jpeg", nil
	}

	if err := png.Encode(&buf, scaled); err != nil {
		return nil, "", err
	}
	return buf.Bytes(), "image/png", nil
}

func (ip *ImageProxy) setHeaders(c echo.Context, contentType string) {
	if contentType == "" {
		contentType = "application/octet-stream"
	}

	headers := c.Response().Header()
	headers.Set(echo.HeaderContentType, contentType)
	headers.Set(echo.HeaderCacheControl, "public, max-age=31536000")
	headers.Set("Access-Control-Allow-Origin", "*")
	headers.Set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
	headers.Set("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept")
	headers.Set("Cross-Origin-Resource-Policy", "cross-origin")
}

func (ip *ImageProxy) ProxyImage(c echo.Context) (err error) {
	defer util.HandlePanicInModuleWithError("util/ImageProxy", &err)

	url := c.QueryParam("url")
	headersJSON := c.QueryParam("headers")

	if url == "" {
		return c.String(echo.ErrBadRequest.Code, "No URL provided")
	}

	if err := security.ValidateOutboundUrl(url); err != nil {
		return c.String(http.StatusForbidden, err.Error())
	}

	headers := make(map[string]string)
	if headersJSON != "" {
		if err := json.Unmarshal([]byte(headersJSON), &headers); err != nil {
			return c.String(echo.ErrBadRequest.Code, "Error parsing headers JSON")
		}
	}

	imageBuffer, contentType, err := ip.GetImageWithOptions(url, headers, ImageOptions{
		Width:  clampImageDimension(c.QueryParam("w")),
		Height: clampImageDimension(c.QueryParam("h")),
	})
	if err != nil {
		return c.String(echo.ErrInternalServerError.Code, "Error fetching image")
	}
	ip.setHeaders(c, contentType)

	return c.Blob(http.StatusOK, c.Response().Header().Get(echo.HeaderContentType), imageBuffer)
}

func clampImageDimension(raw string) int {
	value, err := strconv.Atoi(raw)
	if err != nil || value <= 0 {
		return 0
	}
	if value > 4096 {
		return 4096
	}
	return value
}
