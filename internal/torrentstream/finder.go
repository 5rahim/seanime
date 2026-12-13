package torrentstream

import (
	"context"
	"fmt"
	"seanime/internal/api/anilist"
	"seanime/internal/database/db_bridge"
	hibiketorrent "seanime/internal/extension/hibike/torrent"
	"seanime/internal/library/anime"
	torrentanalyzer "seanime/internal/torrents/analyzer"
	"seanime/internal/torrents/autoselect"
	"seanime/internal/util"
	"seanime/internal/util/torrentutil"

	"github.com/anacrolix/torrent"
	"github.com/samber/lo"
)

var (
	ErrNoTorrentsFound = fmt.Errorf("no torrents found, please select manually")
	ErrNoEpisodeFound  = fmt.Errorf("could not select episode from torrents, please select manually")
)

type (
	playbackTorrent struct {
		Torrent         *torrent.Torrent
		File            *torrent.File
		OriginalTorrent *hibiketorrent.AnimeTorrent
	}
)

func countPlayableVideoFiles(files []*torrent.File) int {
	count := 0
	for _, f := range files {
		if f != nil && isPlayableVideoFile(f.Path()) {
			count++
		}
	}
	return count
}

func resolveBatchHistoryFileIndex(batchFiles *hibiketorrent.BatchEpisodeFiles, episodeNumber int, aniDbEpisode string) (*int, *hibiketorrent.BatchEpisodeFiles) {
	if batchFiles == nil || len(batchFiles.Files) == 0 {
		return nil, nil
	}

	var matched *hibiketorrent.AnimeTorrentFile
	var curr *hibiketorrent.AnimeTorrentFile
	for _, f := range batchFiles.Files {
		if f != nil && f.Index == batchFiles.Current {
			curr = f
			break
		}
	}

	if batchFiles.CurrentAniDBEpisode == aniDbEpisode && curr != nil {
		matched = curr
	}

	if matched == nil && curr != nil && curr.EpisodeNumber > 0 {
		targetEpNum := curr.EpisodeNumber + (episodeNumber - batchFiles.CurrentEpisodeNumber)
		for _, f := range batchFiles.Files {
			if f != nil && f.EpisodeNumber == targetEpNum {
				matched = f
				break
			}
		}
	}

	if matched == nil && episodeNumber > 0 {
		for _, f := range batchFiles.Files {
			if f != nil && f.EpisodeNumber == episodeNumber {
				matched = f
				break
			}
		}
	}

	if matched == nil {
		return nil, batchFiles
	}

	idx := matched.Index
	updated := &hibiketorrent.BatchEpisodeFiles{
		Current:              idx,
		Files:                batchFiles.Files,
		CurrentEpisodeNumber: episodeNumber,
		CurrentAniDBEpisode:  aniDbEpisode,
	}
	return &idx, updated
}

func (r *Repository) findBestTorrentFromBatchHistory(ctx context.Context, history *BatchHistoryResponse, media *anilist.CompleteAnime, aniDbEpisode string, episodeNumber int) (*playbackTorrent, *hibiketorrent.BatchEpisodeFiles, error) {
	if history == nil || history.Torrent == nil || !history.Torrent.IsBatch {
		return nil, nil, nil
	}

	chosenIndex, updatedBatchFiles := resolveBatchHistoryFileIndex(history.BatchEpisodeFiles, episodeNumber, aniDbEpisode)
	r.logger.Debug().
		Str("torrent", history.Torrent.Name).
		Int("episode", episodeNumber).
		Interface("chosenIndex", chosenIndex).
		Msg("torrentstream: Trying saved batch history before searching providers")

	stream, err := r.findBestTorrentFromManualSelection(ctx, history.Torrent, media, aniDbEpisode, chosenIndex)
	if err != nil {
		return nil, nil, err
	}
	if stream != nil {
		stream.OriginalTorrent = history.Torrent
	}
	return stream, updatedBatchFiles, nil
}

// setPriorityDownloadStrategy sets piece priorities for optimal streaming experience
// This helps to optimize initial buffering, seeking, and end-of-file playback
func (r *Repository) setPriorityDownloadStrategy(t *torrent.Torrent, file *torrent.File) {
	torrentutil.PrioritizeDownloadPieces(t, file, r.logger)
}

func (r *Repository) findBestTorrent(ctx context.Context, media *anilist.CompleteAnime, aniDbEpisode string, episodeNumber int) (ret *playbackTorrent, err error) {
	defer util.HandlePanicInModuleWithError("torrentstream/findBestTorrent", &err)

	r.logger.Debug().Msgf("torrentstream: Finding best torrent for %s, Episode %d", media.GetTitleSafe(), episodeNumber)

	if r.settings.IsAbsent() {
		return nil, fmt.Errorf("torrent streaming is disabled")
	}

	r.sendStateEvent(eventLoading, TLSStateSearchingTorrents)

	profile, found := db_bridge.FindAutoSelectProfile(r.db)
	if !found {
		resolution := r.settings.MustGet().PreferredResolution
		if resolution == "" {
			resolution = "1080p"
		}
		profile = &anime.AutoSelectProfile{
			Resolutions: []string{resolution},
			MinSeeders:  0,
		}
	}

	result, err := r.autoSelect.FindBestTorrent(
		ctx,
		media,
		episodeNumber,
		profile,
		autoselect.SelectionModeTorrent,
		nil,
		r.client,
		nil,
	)
	if err != nil {
		r.logger.Error().Err(err).Msg("torrentstream: Auto-select failed")
		if err.Error() == "no torrents found" {
			return nil, ErrNoTorrentsFound
		}
		return nil, err
	}

	if result.Torrent == nil || result.File == nil {
		return nil, ErrNoEpisodeFound
	}

	r.logger.Info().Msgf("torrentstream: Auto-selected torrent: %s", result.Torrent.Name())
	r.logger.Debug().Msgf("torrentstream: Selected file: %s", result.File.DisplayPath())

	// Set priority
	r.setPriorityDownloadStrategy(result.Torrent, result.File)

	ret = &playbackTorrent{
		Torrent:         result.Torrent,
		File:            result.File,
		OriginalTorrent: result.OriginalTorrent,
	}

	return ret, nil
}

// findBestTorrentFromManualSelection is like findBestTorrent but no need to search for the best torrent first
func (r *Repository) findBestTorrentFromManualSelection(ctx context.Context, t *hibiketorrent.AnimeTorrent, media *anilist.CompleteAnime, aniDbEpisode string, chosenFileIndex *int) (*playbackTorrent, error) {

	r.logger.Debug().Msgf("torrentstream: Analyzing torrent from %s for %s", t.Link, media.GetTitleSafe())

	// First, add the torrent
	magnet, err := r.torrentRepository.ResolveMagnetLink(t)
	if err != nil {
		r.logger.Error().Err(err).Msgf("torrentstream: Error scraping magnet link for %s", t.Link)
		return nil, fmt.Errorf("could not get magnet link from %s", t.Link)
	}
	t.MagnetLink = magnet
	selectedTorrent, err := r.client.AddTorrent(ctx, magnet)
	if err != nil {
		r.logger.Error().Err(err).Msgf("torrentstream: Error adding torrent %s", t.Link)
		return nil, err
	}

	// If the torrent has only one file, return it
	if len(selectedTorrent.Files()) == 1 {
		tFile := selectedTorrent.Files()[0]
		tFile.Download()
		r.setPriorityDownloadStrategy(selectedTorrent, tFile)
		r.logger.Debug().Msgf("torrentstream: Found single file torrent: %s", tFile.DisplayPath())

		return &playbackTorrent{
			Torrent: selectedTorrent,
			File:    tFile,
		}, nil
	}

	var fileIndex int

	// If the file index is already selected
	if chosenFileIndex != nil {

		fileIndex = *chosenFileIndex

	} else {

		// We know the torrent has multiple files, so we'll need to analyze it
		filepaths := lo.Map(selectedTorrent.Files(), func(f *torrent.File, _ int) string {
			return f.DisplayPath()
		})

		if len(filepaths) == 0 {
			r.logger.Error().Msg("torrentstream: No files found in the torrent")
			return nil, fmt.Errorf("no files found in the torrent")
		}

		// Create a new Torrent Analyzer
		analyzer := torrentanalyzer.NewAnalyzer(&torrentanalyzer.NewAnalyzerOptions{
			Logger:              r.logger,
			Filepaths:           filepaths,
			Media:               media,
			PlatformRef:         r.platformRef,
			MetadataProviderRef: r.metadataProviderRef,
			ForceMatch:          true,
		})

		// Analyze torrent files
		analysis, err := analyzer.AnalyzeTorrentFiles()
		if err != nil {
			r.logger.Warn().Err(err).Msg("torrentstream: Error analyzing torrent files")
			// Remove torrent on failure
			go func() {
				_ = r.client.RemoveTorrent(selectedTorrent.InfoHash().AsString())
			}()
			return nil, err
		}

		analysisFile, found := analysis.GetFileByAniDBEpisode(aniDbEpisode)
		// Check if analyzer found the episode
		if !found {
			r.logger.Error().Msgf("torrentstream: Failed to auto-select episode from torrent %s", selectedTorrent.Info().Name)
			// Remove torrent on failure
			go func() {
				_ = r.client.RemoveTorrent(selectedTorrent.InfoHash().AsString())
			}()
			return nil, ErrNoEpisodeFound
		}

		r.logger.Debug().Msgf("torrentstream: Found corresponding file for episode %s: %s", aniDbEpisode, analysisFile.GetLocalFile().Name)

		fileIndex = analysisFile.GetIndex()

	}

	// Download the file and unselect the rest
	for i, f := range selectedTorrent.Files() {
		if i != fileIndex {
			f.SetPriority(torrent.PiecePriorityNone)
		}
	}
	//selectedTorrent.Files()[fileIndex].SetPriority(torrent.PiecePriorityNormal)
	r.logger.Debug().Msgf("torrentstream: Selected torrent %s", selectedTorrent.Files()[fileIndex].DisplayPath())

	tFile := selectedTorrent.Files()[fileIndex]
	tFile.Download()
	r.setPriorityDownloadStrategy(selectedTorrent, tFile)

	ret := &playbackTorrent{
		Torrent: selectedTorrent,
		File:    selectedTorrent.Files()[fileIndex],
	}

	return ret, nil
}
