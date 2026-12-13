package handlers

import (
	"errors"
	"os"
	"seanime/internal/api/anilist"
	"seanime/internal/api/metadata"
	"seanime/internal/database/models"
	"seanime/internal/events"
	hibiketorrent "seanime/internal/extension/hibike/torrent"
	"seanime/internal/torrentstream"
	"seanime/internal/util"

	"github.com/labstack/echo/v4"
)

// HandleGetTorrentstreamSettings
//
//	@summary get torrentstream settings.
//	@desc This returns the torrentstream settings.
//	@returns models.TorrentstreamSettings
//	@route /api/v1/torrentstream/settings [GET]
func (h *Handler) HandleGetTorrentstreamSettings(c echo.Context) error {
	torrentstreamSettings, found := h.App.Database.GetTorrentstreamSettings()
	if !found {
		return h.RespondWithError(c, errors.New("torrent streaming settings not found"))
	}

	return h.RespondWithData(c, torrentstreamSettings)
}

// HandleSaveTorrentstreamSettings
//
//	@summary save torrentstream settings.
//	@desc This saves the torrentstream settings.
//	@desc The client should refetch the server status.
//	@returns models.TorrentstreamSettings
//	@route /api/v1/torrentstream/settings [PATCH]
func (h *Handler) HandleSaveTorrentstreamSettings(c echo.Context) error {

	type body struct {
		Settings models.TorrentstreamSettings `json:"settings"`
	}

	var b body
	if err := c.Bind(&b); err != nil {
		return h.RespondWithError(c, err)
	}

	prevSettings, _ := h.App.Database.GetTorrentstreamSettings()
	if err := h.guardStrictTorrentstreamRootMutation(c, prevSettings, &b.Settings); err != nil {
		return err
	}

	// Validate the download directory
	if b.Settings.DownloadDir != "" {
		dir, err := os.Stat(util.ResolvePhysicalPath(b.Settings.DownloadDir))
		if err != nil {
			h.App.Logger.Error().Err(err).Msgf("torrentstream: Download directory %s does not exist", b.Settings.DownloadDir)
			h.App.WSEventManager.SendEvent(events.ErrorToast, "Download directory does not exist")
			b.Settings.DownloadDir = ""
		}
		if !dir.IsDir() {
			h.App.Logger.Error().Msgf("torrentstream: Download directory %s is not a directory", b.Settings.DownloadDir)
			h.App.WSEventManager.SendEvent(events.ErrorToast, "Download directory is not a directory")
			b.Settings.DownloadDir = ""
		}
	}

	settings, err := h.App.Database.UpsertTorrentstreamSettings(&b.Settings)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	h.App.InitOrRefreshTorrentstreamSettings()

	return h.RespondWithData(c, settings)
}

// HandleGetTorrentstreamTorrentFilePreviews
//
//	@summary get list of torrent files from a batch
//	@desc This returns a list of file previews from the torrent
//	@returns []torrentstream.FilePreview
//	@route /api/v1/torrentstream/torrent-file-previews [POST]
func (h *Handler) HandleGetTorrentstreamTorrentFilePreviews(c echo.Context) error {
	type body struct {
		Torrent       *hibiketorrent.AnimeTorrent `json:"torrent"`
		EpisodeNumber int                         `json:"episodeNumber"`
		Media         *anilist.BaseAnime          `json:"media"`
	}
	var b body
	if err := c.Bind(&b); err != nil {
		return h.RespondWithError(c, err)
	}

	magnet, err := h.App.TorrentRepository.ResolveMagnetLink(b.Torrent)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	// Get the media metadata
	animeMetadata, _ := h.App.MetadataProviderRef.Get().GetAnimeMetadata(metadata.AnilistPlatform, b.Media.ID)
	absoluteOffset := 0
	if animeMetadata != nil {
		absoluteOffset = animeMetadata.GetOffset()
	}

	files, err := h.App.TorrentstreamRepository.GetTorrentFilePreviewsFromManualSelection(&torrentstream.GetTorrentFilePreviewsOptions{
		Torrent:        b.Torrent,
		Magnet:         magnet,
		EpisodeNumber:  b.EpisodeNumber,
		AbsoluteOffset: absoluteOffset,
		Media:          b.Media,
	})
	if err != nil {
		return h.RespondWithError(c, err)
	}

	return h.RespondWithData(c, files)
}

// HandleTorrentstreamStartStream
//
//	@summary starts a torrent stream.
//	@desc This starts the entire streaming process.
//	@returns bool
//	@route /api/v1/torrentstream/start [POST]
func (h *Handler) HandleTorrentstreamStartStream(c echo.Context) error {

	type body struct {
		MediaId           int                              `json:"mediaId"`
		EpisodeNumber     int                              `json:"episodeNumber"`
		AniDBEpisode      string                           `json:"aniDBEpisode"`
		AutoSelect        bool                             `json:"autoSelect"`
		Torrent           *hibiketorrent.AnimeTorrent      `json:"torrent,omitempty"` // Nil if autoSelect is true
		FileIndex         *int                             `json:"fileIndex,omitempty"`
		PlaybackType      torrentstream.PlaybackType       `json:"playbackType"` // "default" or "externalPlayerLink"
		ClientId          string                           `json:"clientId"`
		BatchEpisodeFiles *hibiketorrent.BatchEpisodeFiles `json:"batchEpisodeFiles,omitempty"`
		// Preload is true if the stream should only be prepared.
		Preload bool `json:"preload,omitempty"`
	}

	var b body
	if err := c.Bind(&b); err != nil {
		return h.RespondWithError(c, err)
	}

	b.ClientId = getRequestClientId(c, b.ClientId)

	userAgent := c.Request().Header.Get("User-Agent")

	opts := &torrentstream.StartStreamOptions{
		MediaId:           b.MediaId,
		EpisodeNumber:     b.EpisodeNumber,
		AniDBEpisode:      b.AniDBEpisode,
		AutoSelect:        b.AutoSelect,
		Torrent:           b.Torrent,
		FileIndex:         b.FileIndex,
		UserAgent:         userAgent,
		ClientId:          b.ClientId,
		PlaybackType:      b.PlaybackType,
		BatchEpisodeFiles: b.BatchEpisodeFiles,
	}

	if !b.Preload {
		err := h.App.TorrentstreamRepository.StartStream(c.Request().Context(), opts)
		if err != nil {
			return h.RespondWithError(c, err)
		}
	} else {
		err := h.App.TorrentstreamRepository.PreloadStream(c.Request().Context(), opts)
		if err != nil {
			return h.RespondWithError(c, err)
		}
	}

	return h.RespondWithData(c, true)
}

// HandleTorrentstreamStopStream
//
//	@summary stop a torrent stream.
//	@desc This stops the entire streaming process and drops the torrent if it's below a threshold.
//	@desc This is made to be used while the stream is running.
//	@returns bool
//	@route /api/v1/torrentstream/stop [POST]
func (h *Handler) HandleTorrentstreamStopStream(c echo.Context) error {

	err := h.App.TorrentstreamRepository.StopStream()
	if err != nil {
		return h.RespondWithError(c, err)
	}

	return h.RespondWithData(c, true)
}

// HandleTorrentstreamDropTorrent
//
//	@summary drops a torrent stream.
//	@desc This stops the entire streaming process and drops the torrent completely.
//	@desc This is made to be used to force drop a torrent.
//	@returns bool
//	@route /api/v1/torrentstream/drop [POST]
func (h *Handler) HandleTorrentstreamDropTorrent(c echo.Context) error {

	err := h.App.TorrentstreamRepository.DropTorrent()
	if err != nil {
		return h.RespondWithError(c, err)
	}

	return h.RespondWithData(c, true)
}

// HandleGetTorrentstreamBatchHistory
//
//	@summary returns the most recent batch selected.
//	@desc This returns the most recent batch selected.
//	@returns torrentstream.BatchHistoryResponse
//	@route /api/v1/torrentstream/batch-history [POST]
func (h *Handler) HandleGetTorrentstreamBatchHistory(c echo.Context) error {
	type body struct {
		MediaID int `json:"mediaId"`
	}
	var b body
	if err := c.Bind(&b); err != nil {
		return h.RespondWithError(c, err)
	}

	if b.MediaID == 0 {
		return h.RespondWithData(c, &torrentstream.BatchHistoryResponse{})
	}

	ret := h.App.TorrentstreamRepository.GetBatchHistory(b.MediaID)
	return h.RespondWithData(c, ret)
}

// HandleDeleteTorrentstreamBatchHistory
//
//	@summary deletes the saved batch selection.
//	@desc This clears the saved previous batch selection for a media entry.
//	@returns bool
//	@route /api/v1/torrentstream/batch-history/delete [POST]
func (h *Handler) HandleDeleteTorrentstreamBatchHistory(c echo.Context) error {
	type body struct {
		MediaID int `json:"mediaId"`
	}
	var b body
	if err := c.Bind(&b); err != nil {
		return h.RespondWithError(c, err)
	}

	if err := h.App.TorrentstreamRepository.DeleteBatchHistory(b.MediaID); err != nil {
		return h.RespondWithError(c, err)
	}

	return h.RespondWithData(c, true)
}

// route /api/v1/torrentstream/stream/*
func (h *Handler) HandleTorrentstreamServeStream(c echo.Context) error {
	h.App.TorrentstreamRepository.HTTPStreamHandler().ServeHTTP(c.Response().Writer, c.Request())
	return nil
}

// HandleGetTorrentstreamMagnetFilePreviews
//
//	@summary resolves a raw magnet URI and returns file previews without requiring an AniList media entry.
//	@returns torrentstream.MagnetFilePreviewsResponse
//	@route /api/v1/torrentstream/magnet/previews [POST]
func (h *Handler) HandleGetTorrentstreamMagnetFilePreviews(c echo.Context) error {
	type body struct {
		Magnet string `json:"magnet"`
	}
	var b body
	if err := c.Bind(&b); err != nil {
		return h.RespondWithError(c, err)
	}

	res, err := h.App.TorrentstreamRepository.GetMagnetFilePreviews(c.Request().Context(), b.Magnet)
	if err != nil {
		return h.RespondWithError(c, err)
	}

	return h.RespondWithData(c, res)
}

// HandleStartTorrentstreamMagnetStream
//
//	@summary starts streaming a file directly from a magnet URI.
//	@returns bool
//	@route /api/v1/torrentstream/magnet/start [POST]
func (h *Handler) HandleStartTorrentstreamMagnetStream(c echo.Context) error {
	type body struct {
		Magnet       string                     `json:"magnet"`
		FileIndex    int                        `json:"fileIndex"`
		WindowTitle  string                     `json:"windowTitle,omitempty"`
		PlaybackType torrentstream.PlaybackType `json:"playbackType"`
		ClientId     string                     `json:"clientId"`
	}
	var b body
	if err := c.Bind(&b); err != nil {
		return h.RespondWithError(c, err)
	}

	b.ClientId = getRequestClientId(c, b.ClientId)
	userAgent := c.Request().Header.Get("User-Agent")

	err := h.App.TorrentstreamRepository.StartUntrackedStream(c.Request().Context(), &torrentstream.StartUntrackedStreamOptions{
		Magnet:       b.Magnet,
		FileIndex:    b.FileIndex,
		WindowTitle:  b.WindowTitle,
		UserAgent:    userAgent,
		ClientId:     b.ClientId,
		PlaybackType: b.PlaybackType,
	})
	if err != nil {
		return h.RespondWithError(c, err)
	}

	return h.RespondWithData(c, true)
}

// HandleCancelTorrentstreamMagnetPreview
//
//	@summary cancels and drops any cached magnet preview torrent.
//	@returns bool
//	@route /api/v1/torrentstream/magnet/cancel-preview [POST]
func (h *Handler) HandleCancelTorrentstreamMagnetPreview(c echo.Context) error {
	h.App.TorrentstreamRepository.CancelMagnetPreview()
	return h.RespondWithData(c, true)
}
