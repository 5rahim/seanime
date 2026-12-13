package autoselect

import (
	"context"
	"fmt"
	"seanime/internal/api/anilist"
	hibiketorrent "seanime/internal/extension/hibike/torrent"
	"seanime/internal/library/anime"
	itorrent "seanime/internal/torrents/torrent"
	"seanime/internal/util"
	"slices"
	"sync"
	"time"

	"github.com/samber/lo"
)

func (s *AutoSelect) Search(ctx context.Context, media *anilist.BaseAnime, episodeNumber int, profile *anime.AutoSelectProfile) ([]*hibiketorrent.AnimeTorrent, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if media == nil {
		return nil, fmt.Errorf("media cannot be nil")
	}
	return s.search(ctx, media.ToCompleteAnime(), episodeNumber, profile)
}

func (s *AutoSelect) SearchFresh(ctx context.Context, media *anilist.BaseAnime, episodeNumber int, profile *anime.AutoSelectProfile) ([]*hibiketorrent.AnimeTorrent, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	ctx = context.WithValue(ctx, freshSearchKey, true)
	return s.Search(ctx, media, episodeNumber, profile)
}

func (s *AutoSelect) search(ctx context.Context, media *anilist.CompleteAnime, episodeNumber int, profile *anime.AutoSelectProfile) ([]*hibiketorrent.AnimeTorrent, error) {
	s.log("Starting auto-select search")
	s.logger.Debug().Msgf("autoselect: Searching for episode %d of %s", episodeNumber, media.GetTitleSafe())

	// 1. Get providers to search
	providers := s.getProvidersToSearch(profile)
	if len(providers) == 0 {
		return nil, fmt.Errorf("no providers available")
	}

	s.logger.Debug().Strs("providers", providers).Msg("autoselect: Using providers")
	s.log(fmt.Sprintf("Searching with providers: %v", providers))

	// 2. Determine initial batch search capability
	shouldSearchBatch := s.shouldSearchBatch(media)

	// 3. Search concurrently from all providers
	allTorrents, err := s.searchFromProviders(ctx, providers, media, episodeNumber, shouldSearchBatch, profile)
	if err != nil {
		return nil, err
	}

	if len(allTorrents) == 0 {
		s.logger.Warn().Msg("autoselect: No torrents found")
		s.log("No torrents found")
		return nil, ErrNoTorrentsFound
	}

	s.logger.Debug().Int("count", len(allTorrents)).Msg("autoselect: Total unique torrents found")
	s.log(fmt.Sprintf("Total unique torrents: %d", len(allTorrents)))

	return allTorrents, nil
}

// getProvidersToSearch returns the list of providers to search.
func (s *AutoSelect) getProvidersToSearch(profile *anime.AutoSelectProfile) []string {
	// Use profile providers if available
	if profile != nil && len(profile.Providers) > 0 {
		// Take 3 max
		maxProviders := 3
		if len(profile.Providers) < maxProviders {
			maxProviders = len(profile.Providers)
		}
		return profile.Providers[:maxProviders]
	}

	// Fall back to default provider
	defaultProviderExtension, ok := s.torrentRepository.GetDefaultAnimeProviderExtension()
	if !ok {
		s.logger.Error().Msg("autoselect: Default provider extension not found")
		return nil
	}
	return []string{defaultProviderExtension.GetID()}
}

// searchFromProviders searches concurrently from all providers and deduplicates results.
func (s *AutoSelect) searchFromProviders(
	ctx context.Context,
	providers []string,
	media *anilist.CompleteAnime,
	episodeNumber int,
	shouldSearchBatch bool,
	profile *anime.AutoSelectProfile,
) ([]*hibiketorrent.AnimeTorrent, error) {

	type providerResult struct {
		torrents []*hibiketorrent.AnimeTorrent
		err      error
	}

	results := make(chan providerResult, len(providers))
	var wg sync.WaitGroup

	// Search from each provider concurrently
	for _, provider := range providers {
		wg.Add(1)
		go func(providerID string) {
			defer wg.Done()

			torrents, err := s.searchFromProvider(ctx, providerID, media, episodeNumber, shouldSearchBatch, profile)
			results <- providerResult{
				torrents: torrents,
				err:      err,
			}
		}(provider)
	}

	// Close results channel when all searches are done
	go func() {
		wg.Wait()
		close(results)
	}()

	// Collect and deduplicate results
	infohashes := make(map[string]struct{})
	var allTorrents []*hibiketorrent.AnimeTorrent
	var lastErr error

	for result := range results {
		if result.err != nil {
			lastErr = result.err
			continue
		}

		for _, t := range result.torrents {
			if _, exists := infohashes[t.InfoHash]; !exists {
				allTorrents = append(allTorrents, t)
				infohashes[t.InfoHash] = struct{}{}
			}
		}
	}

	// If no torrents found from any provider, return the last error
	if len(allTorrents) == 0 && lastErr != nil {
		return nil, lastErr
	}

	return allTorrents, nil
}

// searchFromProvider searches from a single provider with batch/single fallback logic.
func (s *AutoSelect) searchFromProvider(
	ctx context.Context,
	provider string,
	media *anilist.CompleteAnime,
	episodeNumber int,
	shouldSearchBatch bool,
	profile *anime.AutoSelectProfile,
) ([]*hibiketorrent.AnimeTorrent, error) {

	s.logger.Debug().Str("provider", provider).Msg("autoselect: Searching from provider")

	resolutions := []string{""}
	if profile != nil && len(profile.Resolutions) > 0 {
		resolutions = profile.Resolutions
	}

	// Try each resolution until we get results
	var lastSearchErr error
	for _, resolution := range resolutions {
		if resolution != "" {
			s.logger.Debug().Str("provider", provider).Str("resolution", resolution).Msg("autoselect: Trying resolution")
			s.updateStep(ctx, "searching", fmt.Sprintf("Querying %s for Episode %d [%s]...", provider, episodeNumber, resolution))
		} else {
			s.updateStep(ctx, "searching", fmt.Sprintf("Querying %s for Episode %d...", provider, episodeNumber))
		}

		// Build search options for this resolution
		searchOptions, err := s.buildSearchOptions(provider, media, episodeNumber, shouldSearchBatch, resolution)
		if err != nil {
			s.logger.Warn().Err(err).Str("provider", provider).Msg("autoselect: Failed to build search options")
			continue
		}

		// Search loop with bidirectional batch/single fallback
		var allTorrents []*hibiketorrent.AnimeTorrent
		var weakBatchTorrents []*hibiketorrent.AnimeTorrent
		triedBatch := searchOptions.Batch
		triedSingle := !searchOptions.Batch
		canFallbackToBatch := !media.IsMovie() && media.IsFinished() &&
			(profile == nil || profile.BatchPreference != anime.AutoSelectPreferenceNever)

		for {
			s.logger.Debug().
				Str("provider", provider).
				Bool("batch", searchOptions.Batch).
				Int("episode", episodeNumber).
				Interface("type", searchOptions.Type).
				Str("resolution", resolution).
				Msg("autoselect: Executing search")

			data, err := s.searchAnime(ctx, searchOptions)

			logFound := 0
			if data != nil {
				logFound = len(data.Torrents)
			}
			s.logger.Debug().Str("provider", provider).Int("found", logFound).Msg("autoselect: Search completed")

			// error
			if err != nil {
				lastSearchErr = err
				if searchOptions.Batch && !triedSingle {
					// Batch search failed, retry without batch
					s.logger.Warn().Err(err).Str("provider", provider).Msg("autoselect: Batch search failed, retrying without batch")
					searchOptions.Batch = false
					triedSingle = true
					continue
				}
				if !searchOptions.Batch && canFallbackToBatch && !triedBatch {
					// Single search failed, try batch as fallback
					s.logger.Warn().Err(err).Str("provider", provider).Msg("autoselect: Single search failed, retrying with batch")
					searchOptions.Batch = true
					triedBatch = true
					continue
				}
				// Both paths exhausted, break to try next resolution
				break
			}

			// Handle batch results
			if searchOptions.Batch {
				if data == nil || len(data.Torrents) == 0 {
					if !triedSingle {
						s.logger.Warn().Str("provider", provider).Msg("autoselect: Batch search returned no results, retrying without batch")
						searchOptions.Batch = false
						triedSingle = true
						continue
					}
					break
				}

				// If we already tried single episodes and got nothing, accept any batch torrents found.
				if triedSingle {
					s.logger.Debug().Str("provider", provider).Int("count", len(data.Torrents)).Msg("autoselect: Single-to-batch fallback found batch torrents")
					allTorrents = append(allTorrents, data.Torrents...)
					break
				}

				if !s.validateBatchResults(data.Torrents) {
					s.logger.Warn().Str("provider", provider).Msg("autoselect: Batch results insufficient, retrying without batch")
					weakBatchTorrents = append(weakBatchTorrents, data.Torrents...)
					searchOptions.Batch = false
					triedSingle = true
					continue
				}

				// Found valid batch, add to results
				s.logger.Debug().Str("provider", provider).Int("count", len(data.Torrents)).Msg("autoselect: Found valid batch torrents")
				allTorrents = append(allTorrents, data.Torrents...)

				// Also search for single episodes to maximize results
				s.logger.Debug().Str("provider", provider).Msg("autoselect: Searching for single episodes")
				singleOpts := searchOptions
				singleOpts.Batch = false

				data2, err2 := s.searchAnime(ctx, singleOpts)
				if err2 == nil && data2 != nil && len(data2.Torrents) > 0 {
					s.logger.Debug().Str("provider", provider).Int("count", len(data2.Torrents)).Msg("autoselect: Found single episode torrents")
					allTorrents = append(allTorrents, data2.Torrents...)
				}
				break
			}

			// Single episode search results
			if data != nil && len(data.Torrents) > 0 {
				allTorrents = append(allTorrents, data.Torrents...)
				break
			}

			// Single episode search returned nothing: keep any weak batch hits or fall back to batch search.
			if len(weakBatchTorrents) > 0 {
				s.logger.Debug().Str("provider", provider).Int("count", len(weakBatchTorrents)).Msg("autoselect: Single search empty, keeping earlier batch torrents")
				allTorrents = append(allTorrents, weakBatchTorrents...)
				break
			}
			if canFallbackToBatch && !triedBatch {
				s.logger.Debug().Str("provider", provider).Msg("autoselect: Single search returned no results, retrying with batch")
				searchOptions.Batch = true
				triedBatch = true
				continue
			}
			break
		}

		// If we found results, return them
		if len(allTorrents) > 0 {
			s.logger.Debug().Str("provider", provider).Str("resolution", resolution).Int("count", len(allTorrents)).Msg("autoselect: Found torrents with resolution")
			return allTorrents, nil
		}

		// no results with this resolution, try next one
		if resolution != "" {
			s.logger.Debug().Str("provider", provider).Str("resolution", resolution).Msg("autoselect: No results with this resolution, trying next")
		}
	}

	// no results found with any resolution
	if lastSearchErr != nil {
		return nil, lastSearchErr
	}
	return nil, fmt.Errorf("%w with any resolution", ErrNoTorrentsFound)
}

func (s *AutoSelect) searchAnime(ctx context.Context, opts itorrent.AnimeSearchOptions) (*itorrent.SearchData, error) {
	if fresh, _ := ctx.Value(freshSearchKey).(bool); fresh {
		return s.torrentRepository.SearchAnimeFresh(ctx, opts)
	}
	return s.torrentRepository.SearchAnime(ctx, opts)
}

// isSimultaneousBatchRelease returns true for full-season drops (e.g. Netflix/ONA releases)
// where all episodes release on the same day or within 48 hours.
func isSimultaneousBatchRelease(media *anilist.CompleteAnime) bool {
	if media == nil || media.IsMovie() || !media.IsFinished() || media.GetTotalEpisodeCount() <= 1 {
		return false
	}
	startDate := media.GetStartDate()
	endDate := media.GetEndDate()
	if startDate == nil || startDate.GetYear() == nil || startDate.GetMonth() == nil || startDate.GetDay() == nil {
		return false
	}
	if endDate == nil || endDate.GetYear() == nil || endDate.GetMonth() == nil || endDate.GetDay() == nil {
		return false
	}
	startTime := time.Date(*startDate.GetYear(), time.Month(*startDate.GetMonth()), *startDate.GetDay(), 0, 0, 0, 0, time.UTC)
	endTime := time.Date(*endDate.GetYear(), time.Month(*endDate.GetMonth()), *endDate.GetDay(), 0, 0, 0, 0, time.UTC)
	diff := endTime.Sub(startTime)
	return diff >= 0 && diff <= 48*time.Hour
}

// shouldSearchBatch determines if we should initially attempt to search for batches.
func (s *AutoSelect) shouldSearchBatch(media *anilist.CompleteAnime) bool {
	if media.IsMovie() || !media.IsFinished() {
		return false
	}

	// Simultaneous full-season drops (e.g. Netflix ONA releases) ship as batches immediately.
	if isSimultaneousBatchRelease(media) {
		return true
	}

	// Check if 2 weeks have passed since the anime ended
	// This helps avoid unnecessary batch searches for recently ended series to maximize results
	endDate := media.GetEndDate()
	if endDate != nil && endDate.GetYear() != nil && endDate.GetMonth() != nil && endDate.GetDay() != nil {
		endTime := time.Date(*endDate.GetYear(), time.Month(*endDate.GetMonth()), *endDate.GetDay(), 0, 0, 0, 0, time.UTC)
		twoWeeksAgo := time.Now().UTC().AddDate(0, 0, -14)

		if endTime.After(twoWeeksAgo) {
			return false
		}
	}

	return true
}

// buildSearchOptions constructs the search options based on the provider capabilities and resolution.
func (s *AutoSelect) buildSearchOptions(
	provider string,
	media *anilist.CompleteAnime,
	episodeNumber int,
	batch bool,
	resolution string,
) (itorrent.AnimeSearchOptions, error) {

	ext, ok := s.torrentRepository.GetAnimeProviderExtension(provider)
	if !ok {
		return itorrent.AnimeSearchOptions{}, fmt.Errorf("provider %s not found", provider)
	}

	settings := ext.GetProvider().GetSettings()

	searchType := itorrent.AnimeSearchTypeSmart
	query := ""

	if !settings.CanSmartSearch {
		searchType = itorrent.AnimeSearchTypeSimple
		// Use sanitized romaji title for simple search
		query = util.CleanMediaTitle(media.ToBaseAnime().GetRomajiTitleSafe())
	}

	return itorrent.AnimeSearchOptions{
		Provider:      provider,
		Type:          searchType,
		Media:         media.ToBaseAnime(),
		Query:         query,
		Batch:         batch,
		EpisodeNumber: episodeNumber,
		BestReleases:  false,
		Resolution:    resolution,
		SkipPreviews:  true,
	}, nil
}

// validateBatchResults checks if the batch results are sufficient.
func (s *AutoSelect) validateBatchResults(torrents []*hibiketorrent.AnimeTorrent) bool {
	nbFound := len(torrents)
	seedersArr := lo.Map(torrents, func(t *hibiketorrent.AnimeTorrent, _ int) int {
		return t.Seeders
	})

	if len(seedersArr) == 0 {
		return false
	}

	maxSeeders := slices.Max(seedersArr)
	// Conditions for a "good" batch search result
	if maxSeeders >= 15 || nbFound > 2 {
		return true
	}
	return false
}
