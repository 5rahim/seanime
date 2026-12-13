package torrentstream

import (
	"context"
	"fmt"
	"path/filepath"
	"seanime/internal/api/anilist"
	"seanime/internal/directstream"
	"seanime/internal/events"
	"seanime/internal/library/playbackmanager"
	"seanime/internal/util"
	"seanime/internal/util/comparison"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/5rahim/habari"
	"github.com/anacrolix/torrent"
	"github.com/samber/mo"
)

type MagnetFilePreviewsResponse struct {
	Name             string         `json:"name"`
	InfoHash         string         `json:"infoHash"`
	Magnet           string         `json:"magnet"`
	Files            []*FilePreview `json:"files"`
	SingleVideoIndex *int           `json:"singleVideoIndex,omitempty"`
}

var videoFileExtensions = map[string]struct{}{
	".mkv":  {},
	".mp4":  {},
	".webm": {},
	".avi":  {},
	".mov":  {},
	".m4v":  {},
	".ts":   {},
	".m2ts": {},
	".wmv":  {},
	".flv":  {},
	".ogm":  {},
	".ogv":  {},
}

func isPlayableVideoFile(path string) bool {
	ext := strings.ToLower(filepath.Ext(path))
	_, ok := videoFileExtensions[ext]
	return ok
}

func normalizeMagnetURI(raw string) (string, error) {
	magnet := strings.TrimSpace(raw)
	if !strings.HasPrefix(strings.ToLower(magnet), "magnet:?") {
		return "", fmt.Errorf("invalid magnet link: must start with magnet:?")
	}
	return magnet, nil
}

func (r *Repository) setPreviewTorrent(t *torrent.Torrent) {
	r.previewTorrentMu.Lock()
	defer r.previewTorrentMu.Unlock()

	if r.previewTimer != nil {
		r.previewTimer.Stop()
		r.previewTimer = nil
	}

	if r.previewTorrent != nil && (t == nil || r.previewTorrent.InfoHash() != t.InfoHash()) {
		prev := r.previewTorrent
		r.previewTorrent = nil
		if !r.isTorrentInUse(prev) {
			go prev.Drop()
		}
	}

	r.previewTorrent = t
	if t != nil {
		infoHash := t.InfoHash()
		r.previewTimer = time.AfterFunc(3*time.Minute, func() {
			r.previewTorrentMu.Lock()
			defer r.previewTorrentMu.Unlock()
			if r.previewTorrent != nil && r.previewTorrent.InfoHash() == infoHash {
				stale := r.previewTorrent
				r.previewTorrent = nil
				r.previewTimer = nil
				if !r.isTorrentInUse(stale) {
					go stale.Drop()
				}
			}
		})
	}
}

func (r *Repository) isTorrentInUse(t *torrent.Torrent) bool {
	if t == nil {
		return false
	}
	infoHash := t.InfoHash()
	if r.client != nil && r.client.currentTorrent.IsPresent() && r.client.currentTorrent.MustGet().InfoHash() == infoHash {
		return true
	}
	if prepared, ok := r.preloadedStream.Get(); ok && prepared.Torrent != nil && prepared.Torrent.InfoHash() == infoHash {
		return true
	}
	return false
}

// CancelMagnetPreview drops any cached preview torrent that isn't currently streaming.
func (r *Repository) CancelMagnetPreview() {
	r.setPreviewTorrent(nil)
}

func buildMagnetFilePreviews(files []*torrent.File) ([]*FilePreview, *int) {
	previews := make([]*FilePreview, 0, len(files))
	mu := sync.Mutex{}
	wg := sync.WaitGroup{}

	videoIndices := make([]int, 0, len(files))

	for i, file := range files {
		if isPlayableVideoFile(file.Path()) {
			videoIndices = append(videoIndices, i)
		}
		wg.Add(1)
		go func(i int, file *torrent.File) {
			defer wg.Done()
			defer util.HandlePanicInModuleThen("torrentstream/buildMagnetFilePreviews", func() {})

			base := filepath.Base(file.Path())
			meta := habari.Parse(base)
			displayTitle := base
			parsedEpisodeNumber := -1

			if meta != nil && !comparison.ValueContainsSpecial(base) && !comparison.ValueContainsNC(base) {
				if len(meta.EpisodeNumber) == 1 {
					ep := util.StringToIntMust(meta.EpisodeNumber[0])
					if ep > 0 {
						parsedEpisodeNumber = ep
						displayTitle = fmt.Sprintf("Episode %d", ep)
						if meta.EpisodeTitle != "" {
							displayTitle = fmt.Sprintf("%s - %s", displayTitle, meta.EpisodeTitle)
						}
					}
				}
			}

			mu.Lock()
			previews = append(previews, &FilePreview{
				Path:          file.Path(),
				DisplayPath:   base,
				DisplayTitle:  displayTitle,
				EpisodeNumber: parsedEpisodeNumber,
				IsLikely:      false,
				Index:         i,
			})
			mu.Unlock()
		}(i, file)
	}
	wg.Wait()

	slices.SortFunc(previews, func(a, b *FilePreview) int {
		return a.Index - b.Index
	})

	var singleVideoIndex *int
	if len(videoIndices) == 1 {
		idx := videoIndices[0]
		singleVideoIndex = &idx
		for _, p := range previews {
			if p.Index == idx {
				p.IsLikely = true
			}
		}
	} else if len(files) == 1 {
		idx := 0
		singleVideoIndex = &idx
		previews[0].IsLikely = true
	}

	return previews, singleVideoIndex
}

// GetMagnetFilePreviews resolves metadata for a raw magnet URI without requiring an AniList media entry.
// The torrent stays cached briefly so starting playback immediately afterwards skips re-fetching metadata.
func (r *Repository) GetMagnetFilePreviews(ctx context.Context, rawMagnet string) (ret *MagnetFilePreviewsResponse, err error) {
	defer util.HandlePanicInModuleWithError("torrentstream/GetMagnetFilePreviews", &err)

	if err := r.FailIfNoSettings(); err != nil {
		return nil, err
	}
	if r.client == nil {
		return nil, fmt.Errorf("torrentstream: Torrent streaming is not enabled")
	}

	magnet, err := normalizeMagnetURI(rawMagnet)
	if err != nil {
		return nil, err
	}

	r.logger.Debug().Msg("torrentstream: Fetching file previews for direct magnet")

	selectedTorrent, err := r.client.AddTorrent(ctx, magnet)
	if err != nil {
		r.logger.Error().Err(err).Msg("torrentstream: Error adding direct magnet for previews")
		return nil, err
	}

	r.setPreviewTorrent(selectedTorrent)

	previews, singleVideoIndex := buildMagnetFilePreviews(selectedTorrent.Files())

	return &MagnetFilePreviewsResponse{
		Name:             selectedTorrent.Name(),
		InfoHash:         selectedTorrent.InfoHash().HexString(),
		Magnet:           magnet,
		Files:            previews,
		SingleVideoIndex: singleVideoIndex,
	}, nil
}

// StartUntrackedStream streams a file directly from a magnet URI without requiring an AniList media entry.
func (r *Repository) StartUntrackedStream(ctx context.Context, opts *StartUntrackedStreamOptions) (err error) {
	defer util.HandlePanicInModuleWithError("torrentstream/StartUntrackedStream", &err)

	if err := r.FailIfNoSettings(); err != nil {
		return err
	}
	if r.client == nil {
		return fmt.Errorf("torrentstream: Torrent streaming is not enabled")
	}

	magnet, err := normalizeMagnetURI(opts.Magnet)
	if err != nil {
		return err
	}

	startLaunchTime := time.Now()
	requestId := r.incStartRequestId()
	ctx, finishStart := r.beginStartRequest(ctx, requestId)
	defer finishStart()

	r.playback.currentVideoDuration = 0

	r.logger.Info().
		Str("clientId", opts.ClientId).
		Any("playbackType", opts.PlaybackType).
		Int("fileIndex", opts.FileIndex).
		Msg("torrentstream: Starting direct magnet stream")

	r.sendStateEvent(eventLoading)
	r.wsEventManager.SendEvent(events.ShowIndefiniteLoader, "torrentstream")
	defer func() {
		r.wsEventManager.SendEvent(events.HideIndefiniteLoader, "torrentstream")
	}()

	var readyCh chan struct{}
	var readyChOnce sync.Once
	closeReadyCh := func() {
		if readyCh == nil {
			return
		}
		readyChOnce.Do(func() {
			close(readyCh)
		})
	}

	if opts.PlaybackType == PlaybackTypeNativePlayer {
		r.directStreamManager.BeginOpen(opts.ClientId, "Loading magnet metadata...", func() {
			closeReadyCh()
			_ = r.StopStream(true)
		})
	}

	r.streamActionMu.Lock()
	defer r.streamActionMu.Unlock()

	if !r.isLatestStartRequest(requestId) {
		return nil
	}
	if opts.PlaybackType == PlaybackTypeNativePlayer && !r.directStreamManager.IsOpenActive(opts.ClientId) {
		return nil
	}

	selectedTorrent, err := r.client.AddTorrent(ctx, magnet)
	if err != nil {
		if r.isStaleStartError(err, requestId) {
			return nil
		}
		if opts.PlaybackType == PlaybackTypeNativePlayer {
			r.directStreamManager.AbortOpen(opts.ClientId, err)
		}
		r.sendStateEvent(eventLoadingFailed)
		return err
	}

	files := selectedTorrent.Files()
	if len(files) == 0 {
		err = fmt.Errorf("torrentstream: No files found in torrent")
		if opts.PlaybackType == PlaybackTypeNativePlayer {
			r.directStreamManager.AbortOpen(opts.ClientId, err)
		}
		r.sendStateEvent(eventLoadingFailed)
		return err
	}

	fileIndex := opts.FileIndex
	if fileIndex < 0 || fileIndex >= len(files) {
		// Pick first playable video file, or largest file as fallback.
		bestIdx := -1
		var bestSize int64 = -1
		for i, f := range files {
			if isPlayableVideoFile(f.Path()) {
				bestIdx = i
				break
			}
			if f.Length() > bestSize {
				bestSize = f.Length()
				bestIdx = i
			}
		}
		if bestIdx < 0 {
			bestIdx = 0
		}
		fileIndex = bestIdx
	}

	for i, f := range files {
		if i != fileIndex {
			f.SetPriority(torrent.PiecePriorityNone)
		}
	}
	selectedFile := files[fileIndex]
	selectedFile.Download()
	r.setPriorityDownloadStrategy(selectedTorrent, selectedFile)

	torrentToStream := &playbackTorrent{
		Torrent: selectedTorrent,
		File:    selectedFile,
	}

	if !r.isLatestStartRequest(requestId) {
		r.dropStalePlaybackTorrent(torrentToStream)
		return nil
	}
	if opts.PlaybackType == PlaybackTypeNativePlayer && !r.directStreamManager.IsOpenActive(opts.ClientId) {
		r.dropStalePlaybackTorrent(torrentToStream)
		return nil
	}

	// Clear preview pointer without dropping since we're promoting this torrent to active playback.
	r.previewTorrentMu.Lock()
	if r.previewTimer != nil {
		r.previewTimer.Stop()
		r.previewTimer = nil
	}
	r.previewTorrent = nil
	r.previewTorrentMu.Unlock()

	r.client.currentFile = mo.Some(selectedFile)
	r.client.currentTorrent = mo.Some(selectedTorrent)
	r.client.ResetBaselines()
	r.resetPreloadFlag()
	r.client.cleanupActiveTorrentFiles()
	r.client.recordCachedEpisode(selectedTorrent, selectedFile)
	r.client.dropExcessTorrents()

	r.sendStateEvent(eventLoading, TLSStateSendingStreamToMediaPlayer)

	baseName := filepath.Base(selectedFile.DisplayPath())
	meta := habari.Parse(baseName)
	displayTitle := opts.WindowTitle
	if displayTitle == "" && meta != nil && meta.Title != "" {
		displayTitle = meta.Title
	}
	if displayTitle == "" {
		displayTitle = selectedTorrent.Name()
	}
	if displayTitle == "" {
		displayTitle = baseName
	}

	episodeTitle := baseName
	episodeNumber := 1
	if meta != nil && len(meta.EpisodeNumber) == 1 {
		if ep := util.StringToIntMust(meta.EpisodeNumber[0]); ep > 0 {
			episodeNumber = ep
			episodeTitle = fmt.Sprintf("Episode %d", ep)
			if meta.EpisodeTitle != "" {
				episodeTitle = fmt.Sprintf("%s - %s", episodeTitle, meta.EpisodeTitle)
			}
		}
	}

	torrentSelectionDuration := time.Since(startLaunchTime)
	metadataRetrievalDuration := r.client.lastMetadataDuration

	go func() {
		switch opts.PlaybackType {
		case PlaybackTypeNativePlayer:
			readyCh, err = r.directStreamManager.PlayUntrackedTorrentStream(ctx, directstream.PlayUntrackedTorrentStreamOptions{
				ClientId:      opts.ClientId,
				Title:         displayTitle,
				EpisodeTitle:  episodeTitle,
				EpisodeNumber: episodeNumber,
				Torrent:       selectedTorrent,
				File:          selectedFile,
				DownloadDir:   r.GetDownloadDir(),
				OnTerminate: func() {
					_ = r.StopStream(true)
				},
			})
			if err != nil {
				r.logger.Error().Err(err).Msg("torrentstream: Failed to prepare direct magnet stream")
				r.sendStateEvent(eventLoadingFailed)
				return
			}
			if !r.directStreamManager.IsOpenActive(opts.ClientId) {
				closeReadyCh()
				return
			}
			if !r.directStreamManager.UpdateOpenStep(opts.ClientId, "Downloading metadata...") {
				closeReadyCh()
				return
			}

			firstUsefulBytesTime, waitErr := r.waitForReadyToStream(context.Background(), opts.ClientId, true, startLaunchTime)
			if waitErr != nil {
				r.logger.Error().Err(waitErr).Msg("torrentstream: wait for ready failed")
				closeReadyCh()
				return
			}
			r.logDiagnostics(startLaunchTime, torrentSelectionDuration, metadataRetrievalDuration, firstUsefulBytesTime)
			readyChOnce.Do(func() {
				close(readyCh)
			})

		case PlaybackTypeExternalPlayerLink:
			firstUsefulBytesTime, waitErr := r.waitForReadyToStream(context.Background(), "", false, startLaunchTime)
			if waitErr != nil {
				r.logger.Error().Err(waitErr).Msg("torrentstream: wait for ready failed")
				return
			}
			r.logDiagnostics(startLaunchTime, torrentSelectionDuration, metadataRetrievalDuration, firstUsefulBytesTime)
			r.wsEventManager.SendEventTo(opts.ClientId, events.ExternalPlayerOpenURL, struct {
				Url           string `json:"url"`
				MediaId       int    `json:"mediaId"`
				EpisodeNumber int    `json:"episodeNumber"`
				MediaTitle    string `json:"mediaTitle"`
			}{
				Url:           r.client.GetExternalPlayerStreamingUrl(),
				MediaId:       0,
				EpisodeNumber: episodeNumber,
				MediaTitle:    displayTitle,
			})
			r.sendStateEvent(eventTorrentStartedPlaying)

		default:
			firstUsefulBytesTime, waitErr := r.waitForReadyToStream(context.Background(), "", false, startLaunchTime)
			if waitErr != nil {
				r.logger.Error().Err(waitErr).Msg("torrentstream: wait for ready failed")
				return
			}
			r.logDiagnostics(startLaunchTime, torrentSelectionDuration, metadataRetrievalDuration, firstUsefulBytesTime)
			syntheticMedia := &anilist.BaseAnime{
				ID: 0,
				Title: &anilist.BaseAnime_Title{
					UserPreferred: &displayTitle,
				},
			}
			streamURL := r.client.GetStreamingUrl()
			if err := r.playbackManager.StartStreamingUsingMediaPlayer(displayTitle, &playbackmanager.StartPlayingOptions{
				Payload:   streamURL,
				UserAgent: opts.UserAgent,
				ClientId:  opts.ClientId,
			}, syntheticMedia, fmt.Sprintf("%d", episodeNumber)); err != nil {
				r.sendStateEvent(eventLoadingFailed)
				_ = r.StopStream()
				r.wsEventManager.SendEventTo(opts.ClientId, events.ErrorToast, err.Error())
			}
		}
	}()

	r.sendStateEvent(eventTorrentLoaded)
	r.logger.Info().Msg("torrentstream: Direct magnet stream started")
	return nil
}
