package util

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"seanime/internal/security"
	"seanime/internal/util"
	"seanime/internal/util/netproxy"
	"sort"

	"github.com/imroc/req/v3"
	"github.com/labstack/echo/v4"
)

type ImageProxy struct {
	CacheDir string
}

const maxCachedImageSize = 20 << 20

func (ip *ImageProxy) cacheKey(url string, headers map[string]string) string {
	keys := make([]string, 0, len(headers))
	for key := range headers {
		keys = append(keys, key)
	}
	sort.Strings(keys)

	h := sha256.New()
	_, _ = h.Write([]byte(url))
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
	data, err := os.ReadFile(filepath.Join(ip.CacheDir, key+".bin"))
	if err != nil {
		return nil, "", false
	}
	contentType, err := os.ReadFile(filepath.Join(ip.CacheDir, key+".ct"))
	if err != nil {
		return nil, "", false
	}
	return data, string(contentType), true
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
	key := ip.cacheKey(url, headers)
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
		ip.writeCache(key, body, contentType)
	}

	return body, contentType, nil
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

	imageBuffer, contentType, err := ip.GetImage(url, headers)
	if err != nil {
		return c.String(echo.ErrInternalServerError.Code, "Error fetching image")
	}
	ip.setHeaders(c, contentType)

	return c.Blob(http.StatusOK, c.Response().Header().Get(echo.HeaderContentType), imageBuffer)
}
