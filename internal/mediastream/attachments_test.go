package mediastream

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"seanime/internal/database/models"
	"seanime/internal/mediastream/cassette"
	"seanime/internal/mediastream/videofile"
	"seanime/internal/testutil"
	"testing"

	"github.com/labstack/echo/v4"
	"github.com/samber/mo"
	"github.com/stretchr/testify/require"
)

func newAttachmentsTestEnv(t *testing.T) (repo *Repository, e *echo.Echo, subsDir string, attDir string, secretPath string) {
	t.Helper()

	rootDir := t.TempDir()
	cacheDir := filepath.Join(rootDir, "cache")
	hash := "test-media-hash"
	subsDir = videofile.GetFileSubsCacheDir(cacheDir, hash)
	attDir = videofile.GetFileAttCacheDir(cacheDir, hash)

	require.NoError(t, os.MkdirAll(subsDir, 0755))
	require.NoError(t, os.MkdirAll(attDir, 0755))

	secretPath = filepath.Join(rootDir, "secret.txt")
	require.NoError(t, os.WriteFile(secretPath, []byte("top-secret-content"), 0644))
	require.NoError(t, os.WriteFile(filepath.Join(subsDir, "0.ass"), []byte("subtitle-content"), 0644))
	require.NoError(t, os.WriteFile(filepath.Join(attDir, "Test Font.ttf"), []byte("font-content"), 0644))

	repo = &Repository{
		logger:     testutil.NewTestEnv(t).Logger(),
		settings:   mo.Some(&models.MediastreamSettings{}),
		transcoder: mo.Some(&cassette.Cassette{}),
		cacheDir:   cacheDir,
	}
	repo.playbackManager = NewPlaybackManager(repo)
	repo.playbackManager.currentMediaContainer = mo.Some(&MediaContainer{
		Hash:       hash,
		StreamType: StreamTypeTranscode,
	})

	e = echo.New()
	e.GET("/api/v1/mediastream/subs/*", repo.ServeEchoExtractedSubtitles)
	e.GET("/api/v1/mediastream/att/*", repo.ServeEchoExtractedAttachments)

	return repo, e, subsDir, attDir, secretPath
}

func TestServeEchoExtractedFilesServesValidFiles(t *testing.T) {
	_, e, _, _, _ := newAttachmentsTestEnv(t)

	for _, tc := range []struct {
		name string
		url  string
		body string
	}{
		{
			name: "subtitle",
			url:  "/api/v1/mediastream/subs/0.ass",
			body: "subtitle-content",
		},
		{
			name: "attachment with escaped space",
			url:  "/api/v1/mediastream/att/Test%20Font.ttf",
			body: "font-content",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tc.url, nil)
			rec := httptest.NewRecorder()
			e.ServeHTTP(rec, req)

			require.Equal(t, http.StatusOK, rec.Code)
			require.Equal(t, tc.body, rec.Body.String())
		})
	}
}

func TestServeEchoExtractedFilesRejectsPathTraversal(t *testing.T) {
	repo, e, _, _, _ := newAttachmentsTestEnv(t)

	traversalPayloads := []string{
		"%2e%2e%2f%2e%2e%2f%2e%2e%2f%2e%2e%2fsecret.txt",
		"..%2f..%2f..%2f..%2fsecret.txt",
		"..%5c..%5c..%5c..%5csecret.txt",
		".",
		"..",
	}

	for _, endpoint := range []string{"/api/v1/mediastream/subs/", "/api/v1/mediastream/att/"} {
		for _, payload := range traversalPayloads {
			t.Run(endpoint+payload, func(t *testing.T) {
				req := httptest.NewRequest(http.MethodGet, endpoint+payload, nil)
				rec := httptest.NewRecorder()
				e.ServeHTTP(rec, req)

				require.Equal(t, http.StatusBadRequest, rec.Code)
				require.NotContains(t, rec.Body.String(), "top-secret-content")
			})
		}
	}

	// Verify direct handler invocation with unencoded traversal and invalid escapes in "*" param.
	for _, tc := range []struct {
		name    string
		handler func(echo.Context) error
		param   string
	}{
		{name: "subs direct traversal", handler: repo.ServeEchoExtractedSubtitles, param: "../../../../secret.txt"},
		{name: "att direct traversal", handler: repo.ServeEchoExtractedAttachments, param: "../../../../secret.txt"},
		{name: "subs invalid escape", handler: repo.ServeEchoExtractedSubtitles, param: "%ZZ"},
		{name: "att invalid escape", handler: repo.ServeEchoExtractedAttachments, param: "%ZZ"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			c := e.NewContext(httptest.NewRequest(http.MethodGet, "/", nil), rec)
			c.SetParamNames("*")
			c.SetParamValues(tc.param)

			err := tc.handler(c)
			var httpErr *echo.HTTPError
			require.ErrorAs(t, err, &httpErr)
			require.Equal(t, http.StatusBadRequest, httpErr.Code)
			require.NotContains(t, rec.Body.String(), "top-secret-content")
		})
	}
}

func TestServeEchoExtractedFilesRejectsSymlinksMissingAndDirs(t *testing.T) {
	_, e, subsDir, attDir, secretPath := newAttachmentsTestEnv(t)

	require.NoError(t, os.Symlink(secretPath, filepath.Join(subsDir, "link.ass")))
	require.NoError(t, os.Symlink(secretPath, filepath.Join(attDir, "link.ttf")))
	require.NoError(t, os.Mkdir(filepath.Join(subsDir, "subdir"), 0755))
	require.NoError(t, os.Mkdir(filepath.Join(attDir, "subdir"), 0755))

	for _, urlPath := range []string{
		"/api/v1/mediastream/subs/link.ass",
		"/api/v1/mediastream/att/link.ttf",
		"/api/v1/mediastream/subs/missing.ass",
		"/api/v1/mediastream/att/missing.ttf",
		"/api/v1/mediastream/subs/subdir",
		"/api/v1/mediastream/att/subdir",
	} {
		t.Run(urlPath, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, urlPath, nil)
			rec := httptest.NewRecorder()
			e.ServeHTTP(rec, req)

			require.Equal(t, http.StatusNotFound, rec.Code)
			require.NotContains(t, rec.Body.String(), "top-secret-content")
		})
	}
}
