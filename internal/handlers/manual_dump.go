package handlers

import (
	"errors"

	"seanime/internal/api/anilist"
	"seanime/internal/library/scanner"
	"seanime/internal/util"
	"seanime/internal/util/limiter"

	"github.com/labstack/echo/v4"
)

// DUMMY HANDLER

type RequestBody struct {
	Dir      string `json:"dir"`
	Username string `json:"userName"`
}

// HandleTestDump
//
//	@summary this is a dummy handler for testing purposes.
//	@route /api/v1/test-dump [POST]
func (h *Handler) HandleTestDump(c echo.Context) error {

	body := new(RequestBody)
	if err := c.Bind(body); err != nil {
		return h.RespondWithError(c, err)
	}

	if err := h.guardStrictLocalOnlyAction(c); err != nil {
		return err
	}

	libraryPaths, err := h.App.Database.GetAllLibraryPathsFromSettings()
	if err != nil {
		return h.RespondWithError(c, err)
	}

	resolvedDir := util.ResolvePhysicalPath(body.Dir)
	allowed := false
	for _, libraryPath := range libraryPaths {
		if util.IsSameDir(libraryPath, resolvedDir) || util.IsSubdirectory(libraryPath, resolvedDir) {
			allowed = true
			break
		}
	}
	if !allowed {
		return h.RespondWithError(c, errors.New("directory is not inside a configured library path"))
	}

	localFiles, err := scanner.GetLocalFilesFromDir(body.Dir, h.App.Logger)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	completeAnimeCache := anilist.NewCompleteAnimeCache()

	mc, err := scanner.NewMediaFetcher(c.Request().Context(), &scanner.MediaFetcherOptions{
		Enhanced:               false,
		PlatformRef:            h.App.AnilistPlatformRef,
		MetadataProviderRef:    h.App.MetadataProviderRef,
		LocalFiles:             localFiles,
		CompleteAnimeCache:     completeAnimeCache,
		Logger:                 h.App.Logger,
		AnilistRateLimiter:     limiter.NewAnilistLimiter(),
		DisableAnimeCollection: false,
		ScanLogger:             nil,
	})

	if err != nil {
		return h.RespondWithError(c, err)
	}

	return h.RespondWithData(c, mc.AllMedia)
}
