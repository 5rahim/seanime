package handlers

import (
	"errors"
	"fmt"
	"seanime/internal/api/anilist"
	"seanime/internal/platforms/shared_platform"
	"seanime/internal/util/result"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/labstack/echo/v4"
)

// HandleGetAnimeCollection
//
//	@summary returns the user's AniList anime collection.
//	@desc Calling GET will return the cached anime collection.
//	@desc The manga collection is also refreshed in the background, and upon completion, a WebSocket event is sent.
//	@desc Calling POST will refetch both the anime and manga collections.
//	@returns anilist.AnimeCollection
//	@route /api/v1/anilist/collection [GET,POST]
func (h *Handler) HandleGetAnimeCollection(c echo.Context) error {

	bypassCache := c.Request().Method == "POST"

	if !bypassCache {
		// Get the user's anilist collection
		animeCollection, err := h.App.GetAnimeCollection(false)
		if err != nil {
			return h.RespondWithError(c, err)
		}
		return h.RespondWithData(c, animeCollection)
	}

	animeCollection, err := h.App.RefreshAnimeCollection()
	if err != nil {
		return h.RespondWithError(c, err)
	}

	go func() {
		_, _ = h.App.RefreshMangaCollection()
	}()

	return h.RespondWithData(c, animeCollection)
}

// HandleGetRawAnimeCollection
//
//	@summary returns the user's AniList anime collection without filtering out custom lists.
//	@desc Calling GET will return the cached anime collection.
//	@returns anilist.AnimeCollection
//	@route /api/v1/anilist/collection/raw [GET,POST]
func (h *Handler) HandleGetRawAnimeCollection(c echo.Context) error {

	bypassCache := c.Request().Method == "POST"

	// Get the user's anilist collection
	animeCollection, err := h.App.GetRawAnimeCollection(bypassCache)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	return h.RespondWithData(c, animeCollection)
}

var tagsCache *anilist.MediaTagMap

// HandleGetRawAnimeCollectionTags
//
//	@summary returns the AniList tags for the user's raw anime collection.
//	@desc This runs a dedicated AniList tags query used by the lists page filters.
//	@returns anilist.MediaTagMap
//	@route /api/v1/anilist/collection/raw/tags [GET]
func (h *Handler) HandleGetRawAnimeCollectionTags(c echo.Context) error {
	h.App.OnRefreshAnilistCollectionFuncs.Set("HandleGetRawAnimeCollectionTags", func() {
		tagsCache = nil
	})

	if tagsCache != nil {
		return h.RespondWithData(c, *tagsCache)
	}

	userName := h.App.GetUsername()
	if userName == "" || h.App.GetUser().IsSimulated {
		return h.RespondWithData(c, anilist.MediaTagMap{})
	}

	ret, err := h.App.AnilistPlatformRef.Get().GetAnilistClient().AnimeCollectionTags(c.Request().Context(), &userName)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	tags := anilist.MediaTagMapFromAnimeCollectionTags(ret)
	tagsCache = &tags

	return h.RespondWithData(c, tags)
}

var watchedRelationsCache atomic.Pointer[anilist.WatchedFranchiseRelations]

// HandleGetAnimeCollectionRelations
//
//	@summary returns watched anime IDs and their direct franchise relation IDs for Search season filtering.
//	@route /api/v1/anilist/collection/relations [GET]
//	@returns anilist.WatchedFranchiseRelations
func (h *Handler) HandleGetAnimeCollectionRelations(c echo.Context) error {
	h.App.OnRefreshAnilistCollectionFuncs.Set("HandleGetAnimeCollectionRelations", func() {
		watchedRelationsCache.Store(nil)
	})

	if cached := watchedRelationsCache.Load(); cached != nil {
		return h.RespondWithData(c, cached)
	}

	userName := h.App.GetUsername()
	if userName == "" || h.App.GetUser().IsSimulated {
		return h.RespondWithData(c, &anilist.WatchedFranchiseRelations{
			WatchedIDs:        []int{},
			WatchedRelatedIDs: []int{},
		})
	}

	animeCollection, err := h.App.AnilistPlatformRef.Get().GetAnimeCollectionWithRelations(c.Request().Context())
	if err != nil {
		return h.RespondWithError(c, err)
	}

	relations := anilist.ExtractWatchedFranchiseRelations(animeCollection)
	watchedRelationsCache.Store(relations)

	return h.RespondWithData(c, relations)
}

// HandleEditAnilistListEntry
//
//	@summary updates the user's list entry on Anilist.
//	@desc This is used to edit an entry on AniList.
//	@desc The "type" field is used to determine if the entry is an anime or manga and refreshes the collection accordingly.
//	@desc The client should refetch collection-dependent queries after this mutation.
//	@returns true
//	@route /api/v1/anilist/list-entry [POST]
func (h *Handler) HandleEditAnilistListEntry(c echo.Context) error {

	type body struct {
		MediaId   *int                     `json:"mediaId"`
		Status    *anilist.MediaListStatus `json:"status"`
		Score     *int                     `json:"score"`
		Progress  *int                     `json:"progress"`
		StartDate *anilist.FuzzyDateInput  `json:"startedAt"`
		EndDate   *anilist.FuzzyDateInput  `json:"completedAt"`
		Type      string                   `json:"type"`
	}

	p := new(body)
	if err := c.Bind(p); err != nil {
		return h.RespondWithError(c, err)
	}

	err := h.App.AnilistPlatformRef.Get().UpdateEntry(
		c.Request().Context(),
		*p.MediaId,
		p.Status,
		p.Score,
		p.Progress,
		p.StartDate,
		p.EndDate,
	)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	switch p.Type {
	case "anime":
		_, _ = h.App.RefreshAnimeCollection()
	case "manga":
		_, _ = h.App.RefreshMangaCollection()
	default:
		_, _ = h.App.RefreshAnimeCollection()
		_, _ = h.App.RefreshMangaCollection()
	}

	return h.RespondWithData(c, true)
}

type viewerListCacheEntry struct {
	username string
	lists    *anilist.UserCustomLists
}

var viewerCustomListsCache atomic.Pointer[viewerListCacheEntry]

// Serialize reads and read-modify-writes so a concurrent create or stale GET cannot overwrite a new list.
var viewerCustomListsMu sync.Mutex

// HandleGetAnilistCustomLists
//
//	@summary returns the user's configured AniList custom list names.
//	@desc Combines Viewer.mediaListOptions custom lists (including empty lists) with custom lists present in the raw collection.
//	@returns anilist.UserCustomLists
//	@route /api/v1/anilist/custom-lists [GET]
func (h *Handler) HandleGetAnilistCustomLists(c echo.Context) error {
	h.App.OnRefreshAnilistCollectionFuncs.Set("HandleGetAnilistCustomLists", func() {
		viewerCustomListsCache.Store(nil)
	})

	user := h.App.GetUser()
	token := h.App.GetUserAnilistToken()
	if user == nil || user.IsSimulated || token == "" {
		return h.RespondWithData(c, &anilist.UserCustomLists{
			Anime: []string{},
			Manga: []string{},
		})
	}

	viewerCustomListsMu.Lock()
	defer viewerCustomListsMu.Unlock()
	username := h.App.GetUsername()
	cached := viewerCustomListsCache.Load()
	if cached == nil || cached.username != username {
		lists, err := anilist.GetViewerCustomLists(
			h.App.AnilistPlatformRef.Get().GetAnilistClient(),
			h.App.Logger,
			token,
		)
		if err != nil {
			return h.RespondWithError(c, err)
		}
		cached = &viewerListCacheEntry{username: username, lists: lists}
		viewerCustomListsCache.Store(cached)
	}
	return h.respondCustomLists(c, cached.lists)
}

// HandleCreateAnilistCustomList creates an empty anime list without changing any entry.
func (h *Handler) HandleCreateAnilistCustomList(c echo.Context) error {
	var p struct {
		Name string `json:"name"`
	}
	if err := c.Bind(&p); err != nil {
		return h.RespondWithError(c, err)
	}
	viewerCustomListsMu.Lock()
	defer viewerCustomListsMu.Unlock()
	user := h.App.GetUser()
	token := h.App.GetUserAnilistToken()
	if user == nil || user.IsSimulated || token == "" {
		return h.RespondWithError(c, errors.New("AniList account required to create custom lists"))
	}
	username := h.App.GetUsername()
	lists, err := anilist.CreateAnimeCustomList(h.App.AnilistPlatformRef.Get().GetAnilistClient(), h.App.Logger, token, p.Name)
	if err != nil {
		viewerCustomListsCache.Store(nil)
		return h.RespondWithError(c, err)
	}
	viewerCustomListsCache.Store(&viewerListCacheEntry{username: username, lists: lists})
	return h.respondCustomLists(c, lists)
}

func (h *Handler) respondCustomLists(c echo.Context, cached *anilist.UserCustomLists) error {
	rawCollection, _ := h.App.GetRawAnimeCollection(false)
	mergedAnime := anilist.MergeCustomListNames(cached.Anime, rawCollection)
	mangaLists := make([]string, len(cached.Manga))
	copy(mangaLists, cached.Manga)

	return h.RespondWithData(c, &anilist.UserCustomLists{
		Anime: mergedAnime,
		Manga: mangaLists,
	})
}

// HandleUpdateAnilistCustomLists
//
//	@summary updates the user's AniList custom list memberships for a media entry.
//	@desc Refreshes the corresponding AniList collection so home custom lists reflect changes immediately.
//	@returns true
//	@route /api/v1/anilist/custom-lists [POST]
func (h *Handler) HandleUpdateAnilistCustomLists(c echo.Context) error {
	type body struct {
		MediaId     *int                     `json:"mediaId"`
		CustomLists []string                 `json:"customLists"`
		Status      *anilist.MediaListStatus `json:"status"`
		Type        string                   `json:"type"`
	}

	p := new(body)
	if err := c.Bind(p); err != nil {
		return h.RespondWithError(c, err)
	}
	if p.MediaId == nil || *p.MediaId <= 0 {
		return h.RespondWithError(c, errors.New("mediaId is required"))
	}

	user := h.App.GetUser()
	token := h.App.GetUserAnilistToken()
	if user == nil || user.IsSimulated || token == "" {
		return h.RespondWithError(c, errors.New("AniList account required to update custom lists"))
	}

	if err := anilist.SaveMediaListEntryCustomLists(
		h.App.AnilistPlatformRef.Get().GetAnilistClient(),
		*p.MediaId,
		p.CustomLists,
		p.Status,
		h.App.Logger,
		token,
	); err != nil {
		return h.RespondWithError(c, err)
	}

	switch p.Type {
	case "manga":
		_, _ = h.App.RefreshMangaCollection()
	default:
		_, _ = h.App.RefreshAnimeCollection()
	}

	return h.RespondWithData(c, true)
}

//----------------------------------------------------------------------------------------------------------------------------------------------------

var (
	detailsCache = result.NewCache[int, *anilist.AnimeDetailsById_Media]()
)

// HandleGetAnilistAnimeDetails
//
//	@summary returns more details about an AniList anime entry.
//	@desc This fetches more fields omitted from the base queries.
//	@param id - int - true - "The AniList anime ID"
//	@returns anilist.AnimeDetailsById_Media
//	@route /api/v1/anilist/media-details/{id} [GET]
func (h *Handler) HandleGetAnilistAnimeDetails(c echo.Context) error {

	mId, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return h.RespondWithError(c, err)
	}

	if details, ok := detailsCache.Get(mId); ok {
		return h.RespondWithData(c, details)
	}
	details, err := h.App.AnilistPlatformRef.Get().GetAnimeDetails(c.Request().Context(), mId)
	if err != nil {
		return h.RespondWithError(c, err)
	}
	detailsCache.Set(mId, details)

	return h.RespondWithData(c, details)
}

//----------------------------------------------------------------------------------------------------------------------------------------------------

var studioDetailsMap = result.NewMap[int, *anilist.StudioDetails]()

// HandleGetAnilistStudioDetails
//
//	@summary returns details about a studio.
//	@desc This fetches media produced by the studio.
//	@param id - int - true - "The AniList studio ID"
//	@returns anilist.StudioDetails
//	@route /api/v1/anilist/studio-details/{id} [GET]
func (h *Handler) HandleGetAnilistStudioDetails(c echo.Context) error {

	mId, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return h.RespondWithError(c, err)
	}

	if details, ok := studioDetailsMap.Get(mId); ok {
		return h.RespondWithData(c, details)
	}
	details, err := h.App.AnilistPlatformRef.Get().GetStudioDetails(c.Request().Context(), mId)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	go func() {
		if details != nil {
			studioDetailsMap.Set(mId, details)
		}
	}()

	return h.RespondWithData(c, details)
}

//----------------------------------------------------------------------------------------------------------------------------------------------------

// HandleDeleteAnilistListEntry
//
//	@summary deletes an entry from the user's AniList list.
//	@desc This is used to delete an entry on AniList.
//	@desc The "type" field is used to determine if the entry is an anime or manga and refreshes the collection accordingly.
//	@desc The client should refetch collection-dependent queries after this mutation.
//	@route /api/v1/anilist/list-entry [DELETE]
//	@returns bool
func (h *Handler) HandleDeleteAnilistListEntry(c echo.Context) error {

	type body struct {
		MediaId *int    `json:"mediaId"`
		Type    *string `json:"type"`
	}

	p := new(body)
	if err := c.Bind(p); err != nil {
		return h.RespondWithError(c, err)
	}

	if p.Type == nil || p.MediaId == nil {
		return h.RespondWithError(c, errors.New("missing parameters"))
	}

	var listEntryID int

	switch *p.Type {
	case "anime":
		// Get the list entry ID
		animeCollection, err := h.App.GetAnimeCollection(false)
		if err != nil {
			return h.RespondWithError(c, err)
		}

		listEntry, found := animeCollection.GetListEntryFromAnimeId(*p.MediaId)
		if !found {
			return h.RespondWithError(c, errors.New("list entry not found"))
		}
		listEntryID = listEntry.ID
	case "manga":
		// Get the list entry ID
		mangaCollection, err := h.App.GetMangaCollection(false)
		if err != nil {
			return h.RespondWithError(c, err)
		}

		listEntry, found := mangaCollection.GetListEntryFromMangaId(*p.MediaId)
		if !found {
			return h.RespondWithError(c, errors.New("list entry not found"))
		}
		listEntryID = listEntry.ID
	}

	// Delete the list entry
	err := h.App.AnilistPlatformRef.Get().DeleteEntry(c.Request().Context(), *p.MediaId, listEntryID)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	switch *p.Type {
	case "anime":
		_, _ = h.App.RefreshAnimeCollection()
	case "manga":
		_, _ = h.App.RefreshMangaCollection()
	}

	return h.RespondWithData(c, true)
}

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

var (
	anilistListAnimeCache       = result.NewCache[string, *anilist.ListAnime]()
	anilistListRecentAnimeCache = result.NewCache[string, *anilist.ListRecentAnime]() // holds 1 value
)

// HandleAnilistListAnime
//
//	@summary returns a list of anime based on the search parameters.
//	@desc This is used by the "Discover" and "Advanced Search".
//	@route /api/v1/anilist/list-anime [POST]
//	@returns anilist.ListAnime
func (h *Handler) HandleAnilistListAnime(c echo.Context) error {

	type body struct {
		Page                 *int                   `json:"page,omitempty"`
		Search               *string                `json:"search,omitempty"`
		PerPage              *int                   `json:"perPage,omitempty"`
		Sort                 []*anilist.MediaSort   `json:"sort,omitempty"`
		Status               []*anilist.MediaStatus `json:"status,omitempty"`
		Genres               []*string              `json:"genres,omitempty"`
		Tags                 []*string              `json:"tags,omitempty"`
		AverageScoreGreater  *int                   `json:"averageScore_greater,omitempty"`
		Season               *anilist.MediaSeason   `json:"season,omitempty"`
		SeasonYear           *int                   `json:"seasonYear,omitempty"`
		Format               *anilist.MediaFormat   `json:"format,omitempty"`
		IsAdult              *bool                  `json:"isAdult,omitempty"`
		CountryOfOrigin      *string                `json:"countryOfOrigin,omitempty"`
		CountryOfOriginNotIn []string               `json:"countryOfOriginNotIn,omitempty"`
		Formats              []anilist.MediaFormat  `json:"formats,omitempty"`
		StudioID             *int                   `json:"studioId,omitempty"`
		MainStudioOnly       bool                   `json:"mainStudioOnly,omitempty"`
		IncludeRelations     bool                   `json:"includeRelations,omitempty"`
	}

	p := new(body)
	if err := c.Bind(p); err != nil {
		return h.RespondWithError(c, err)
	}

	if p.Page == nil {
		p.Page = new(1)
	}
	if p.PerPage == nil {
		p.PerPage = new(20)
	}

	var isAdult *bool = nil
	if p.IsAdult != nil {
		isAdult = new(*p.IsAdult && h.App.Settings.GetAnilist().EnableAdultContent)
	}

	cacheKey := anilist.ListAnimeCacheKey(
		p.Page,
		p.Search,
		p.PerPage,
		p.Sort,
		p.Status,
		p.Genres,
		p.Tags,
		p.AverageScoreGreater,
		p.Season,
		p.SeasonYear,
		p.Format,
		isAdult,
		p.CountryOfOrigin,
		p.CountryOfOriginNotIn,
	)
	if len(p.Formats) > 0 {
		cacheKey += fmt.Sprintf("_formats=%q", p.Formats)
	}
	if p.StudioID != nil {
		if *p.StudioID < 1 {
			return h.RespondWithError(c, echo.NewHTTPError(400, "studio ID must be positive"))
		}
		cacheKey += fmt.Sprintf("_studio=%d_main=%t", *p.StudioID, p.MainStudioOnly)
	}
	if p.IncludeRelations {
		cacheKey += "_rel=true"
	}

	cached, ok := anilistListAnimeCache.Get(cacheKey)
	if ok {
		return h.RespondWithData(c, cached)
	}

	client := h.App.AnilistPlatformRef.Get().GetAnilistClient()
	token := h.App.GetUserAnilistToken()
	var ids []int
	if p.StudioID != nil {
		var err error
		ids, err = anilist.StudioMediaIDs(c.Request().Context(), client, *p.StudioID, p.MainStudioOnly, h.App.Logger, token)
		if err != nil {
			return h.RespondWithError(c, err)
		}
	}

	listFn := anilist.ListAnimeM
	if p.IncludeRelations {
		listFn = anilist.ListAnimeWithRelationsM
	}
	ret, err := listFn(
		client,
		p.Page,
		p.Search,
		p.PerPage,
		p.Sort,
		p.Status,
		p.Genres,
		p.Tags,
		p.AverageScoreGreater,
		p.Season,
		p.SeasonYear,
		p.Format,
		isAdult,
		p.CountryOfOrigin,
		p.CountryOfOriginNotIn,
		ids,
		h.App.Logger,
		token,
		p.Formats...,
	)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	if ret != nil {
		anilistListAnimeCache.SetT(cacheKey, ret, time.Minute*10)
	}

	return h.RespondWithData(c, ret)
}

func recentAiringAnimeCacheKey(
	page *int,
	search *string,
	perPage *int,
	airingAtGreater *int,
	airingAtLesser *int,
	notYetAired *bool,
	sort []*anilist.AiringSort,
) string {
	var b strings.Builder
	fmt.Fprintf(&b, "%d|%d|", *page, *perPage)
	if search != nil {
		b.WriteString(*search)
	}
	b.WriteByte('|')
	if airingAtGreater != nil {
		b.WriteString(strconv.Itoa(*airingAtGreater))
	}
	b.WriteByte('|')
	if airingAtLesser != nil {
		b.WriteString(strconv.Itoa(*airingAtLesser))
	}
	b.WriteByte('|')
	if notYetAired != nil {
		b.WriteString(strconv.FormatBool(*notYetAired))
	}
	b.WriteByte('|')
	for i, s := range sort {
		if i > 0 {
			b.WriteByte(',')
		}
		if s != nil {
			b.WriteString(string(*s))
		}
	}
	return b.String()
}

// HandleAnilistListRecentAiringAnime
//
//	@summary returns a list of recently aired anime.
//	@desc This is used by the "Schedule" page to display recently aired anime.
//	@route /api/v1/anilist/list-recent-anime [POST]
//	@returns anilist.ListRecentAnime
func (h *Handler) HandleAnilistListRecentAiringAnime(c echo.Context) error {

	type body struct {
		Page            *int                  `json:"page,omitempty"`
		Search          *string               `json:"search,omitempty"`
		PerPage         *int                  `json:"perPage,omitempty"`
		AiringAtGreater *int                  `json:"airingAt_greater,omitempty"`
		AiringAtLesser  *int                  `json:"airingAt_lesser,omitempty"`
		NotYetAired     *bool                 `json:"notYetAired,omitempty"`
		Sort            []*anilist.AiringSort `json:"sort,omitempty"`
	}

	p := new(body)
	if err := c.Bind(p); err != nil {
		return h.RespondWithError(c, err)
	}

	if p.Page == nil {
		p.Page = new(1)
	}
	if p.PerPage == nil {
		p.PerPage = new(50)
	}

	cacheKey := recentAiringAnimeCacheKey(p.Page, p.Search, p.PerPage, p.AiringAtGreater, p.AiringAtLesser, p.NotYetAired, p.Sort)

	cached, ok := anilistListRecentAnimeCache.Get(cacheKey)
	if ok {
		return h.RespondWithData(c, cached)
	}

	ret, err := anilist.ListRecentAiringAnimeM(
		h.App.AnilistPlatformRef.Get().GetAnilistClient(),
		p.Page,
		p.Search,
		p.PerPage,
		p.AiringAtGreater,
		p.AiringAtLesser,
		p.NotYetAired,
		p.Sort,
		h.App.Logger,
		h.App.GetUserAnilistToken(),
	)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	anilistListRecentAnimeCache.SetT(cacheKey, ret, time.Hour*1)

	return h.RespondWithData(c, ret)
}

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

var anilistMissedSequelsCache = result.NewCache[int, []*anilist.BaseAnime]()

// HandleAnilistListMissedSequels
//
//	@summary returns a list of sequels not in the user's list.
//	@desc This is used by the "Discover" page to display sequels the user may have missed.
//	@route /api/v1/anilist/list-missed-sequels [GET]
//	@returns []anilist.BaseAnime
func (h *Handler) HandleAnilistListMissedSequels(c echo.Context) error {

	cached, ok := anilistMissedSequelsCache.Get(1)
	if ok {
		return h.RespondWithData(c, cached)
	}

	// Get complete anime collection
	animeCollection, err := h.App.AnilistPlatformRef.Get().GetAnimeCollectionWithRelations(c.Request().Context())
	if err != nil {
		return h.RespondWithError(c, err)
	}

	ret, err := anilist.ListMissedSequels(
		h.App.AnilistPlatformRef.Get().GetAnilistClient(),
		animeCollection,
		h.App.Logger,
		h.App.GetUserAnilistToken(),
	)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	anilistMissedSequelsCache.SetT(1, ret, time.Hour*4)

	return h.RespondWithData(c, ret)
}

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

var anilistStatsCache = result.NewCache[int, *anilist.Stats]()

// HandleGetAniListStats
//
//	@summary returns the anilist stats.
//	@desc This returns the AniList stats for the user.
//	@route /api/v1/anilist/stats [GET]
//	@returns anilist.Stats
func (h *Handler) HandleGetAniListStats(c echo.Context) error {
	cached, ok := anilistStatsCache.Get(0)
	if ok {
		return h.RespondWithData(c, cached)
	}

	stats, err := h.App.AnilistPlatformRef.Get().GetViewerStats(c.Request().Context())
	if err != nil {
		return h.RespondWithError(c, err)
	}

	ret, err := anilist.GetStats(
		c.Request().Context(),
		stats,
	)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	anilistStatsCache.SetT(0, ret, time.Hour*1)

	return h.RespondWithData(c, ret)
}

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

// HandleGetAnilistCacheLayerStatus
//
//	@summary returns the status of the AniList cache layer.
//	@desc This returns the status of the AniList cache layer.
//	@route /api/v1/anilist/cache-layer/status [GET]
//	@returns bool
func (h *Handler) HandleGetAnilistCacheLayerStatus(c echo.Context) error {
	return h.RespondWithData(c, shared_platform.IsWorking.Load())
}

// HandleToggleAnilistCacheLayerStatus
//
//	@summary toggles the status of the AniList cache layer.
//	@desc This toggles the status of the AniList cache layer.
//	@route /api/v1/anilist/cache-layer/status [POST]
//	@returns bool
func (h *Handler) HandleToggleAnilistCacheLayerStatus(c echo.Context) error {
	shared_platform.IsWorking.Store(!shared_platform.IsWorking.Load())
	return h.RespondWithData(c, shared_platform.IsWorking.Load())
}
