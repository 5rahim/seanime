package handlers

import (
	"fmt"
	"net/http"
	"seanime/internal/api/anilist"
	"seanime/internal/util/result"
	"strings"
	"time"

	"github.com/labstack/echo/v4"
)

var (
	studioSearchCache  = result.NewBoundedCache[string, *anilist.StudioSearch](128)
	studioCatalogCache = result.NewBoundedCache[string, *anilist.StudioCatalog](256)
)

// HandleAnilistStudioSearch
//
//	@summary searches for studios by name.
//	@route /api/v1/anilist/studio-search [POST]
//	@returns anilist.StudioSearch
func (h *Handler) HandleAnilistStudioSearch(c echo.Context) error {
	type body struct {
		Search string `json:"search"`
	}
	var p body
	if err := c.Bind(&p); err != nil {
		return h.RespondWithError(c, err)
	}
	search := strings.TrimSpace(p.Search)
	length := len([]rune(search))
	if length < 2 || length > 100 {
		return h.RespondWithError(c, echo.NewHTTPError(http.StatusBadRequest, "enter a studio name between 2 and 100 characters"))
	}
	cacheKey := strings.ToLower(search)
	if cached, ok := studioSearchCache.Get(cacheKey); ok {
		return h.RespondWithData(c, cached)
	}
	ret, err := anilist.QueryStudio[anilist.StudioSearch](h.App.AnilistPlatformRef.Get().GetAnilistClient(),
		anilist.StudioSearchDocument, map[string]any{"search": search}, h.App.Logger, h.App.GetUserAnilistToken())
	if err != nil {
		return h.RespondWithError(c, err)
	}
	if ret != nil {
		studioSearchCache.SetT(cacheKey, ret, 10*time.Minute)
	}
	return h.RespondWithData(c, ret)
}

// HandleAnilistStudioCatalog
//
//	@summary lists anime credited to a studio.
//	@route /api/v1/anilist/studio-catalog [POST]
//	@returns anilist.StudioCatalog
func (h *Handler) HandleAnilistStudioCatalog(c echo.Context) error {
	type body struct {
		ID       int                 `json:"id"`
		Page     int                 `json:"page"`
		Sort     []anilist.MediaSort `json:"sort,omitempty"`
		MainOnly bool                `json:"mainOnly"`
	}
	var p body
	if err := c.Bind(&p); err != nil {
		return h.RespondWithError(c, err)
	}
	if p.ID < 1 || p.Page < 1 {
		return h.RespondWithError(c, echo.NewHTTPError(http.StatusBadRequest, "studio and page must be positive"))
	}
	enableAdult := h.App.Settings.GetAnilist().EnableAdultContent
	cacheKey := fmt.Sprintf("%d:%d:%t:%t:%v", p.ID, p.Page, p.MainOnly, enableAdult, p.Sort)
	if cached, ok := studioCatalogCache.Get(cacheKey); ok {
		return h.RespondWithData(c, cached)
	}
	variables := map[string]any{"id": p.ID, "page": p.Page, "sort": p.Sort}
	if p.MainOnly {
		variables["isMain"] = true
	}
	ret, err := anilist.QueryStudio[anilist.StudioCatalog](h.App.AnilistPlatformRef.Get().GetAnilistClient(),
		anilist.StudioCatalogDocument, variables, h.App.Logger, h.App.GetUserAnilistToken())
	if err != nil {
		return h.RespondWithError(c, err)
	}
	if media := ret.GetStudio().GetMedia(); media != nil {
		nodes := media.Nodes[:0]
		for _, anime := range media.Nodes {
			if anime != nil && (enableAdult || anime.IsAdult == nil || !*anime.IsAdult) {
				nodes = append(nodes, anime)
			}
		}
		media.Nodes = nodes
	}
	if ret != nil {
		studioCatalogCache.SetT(cacheKey, ret, 10*time.Minute)
	}
	return h.RespondWithData(c, ret)
}
