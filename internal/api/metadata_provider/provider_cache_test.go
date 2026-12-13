package metadata_provider

import (
	"os"
	"path/filepath"
	"seanime/internal/api/metadata"
	"seanime/internal/extension"
	"seanime/internal/util"
	"seanime/internal/util/filecache"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestProviderDiskAndNegativeCache(t *testing.T) {
	cacheDir := t.TempDir()
	fc, err := filecache.NewCacher(cacheDir)
	require.NoError(t, err)

	logger := util.NewLogger()
	bank := util.NewRef(extension.NewUnifiedBank())

	p1 := NewProvider(&NewProviderImplOptions{
		Logger:           logger,
		FileCacher:       fc,
		ExtensionBankRef: bank,
	}).(*ProviderImpl)

	meta := &metadata.AnimeMetadata{
		Titles: map[string]string{"en": "Cached Show"},
		Episodes: map[string]*metadata.EpisodeMetadata{
			"1": {Title: "Ep 1", EpisodeNumber: 1, Episode: "1"},
		},
		EpisodeCount: 1,
		Mappings:     &metadata.AnimeMappings{AnilistId: 123456},
	}

	p1.writeDiskCache(metadata.AnilistPlatform, 123456, meta)

	// Fresh provider instance with empty in-memory cache should read from disk without network
	p2 := NewProvider(&NewProviderImplOptions{
		Logger:           logger,
		FileCacher:       fc,
		ExtensionBankRef: bank,
	}).(*ProviderImpl)

	got, err := p2.GetAnimeMetadata(metadata.AnilistPlatform, 123456)
	require.NoError(t, err)
	require.Equal(t, "Cached Show", got.Titles["en"])
	require.Equal(t, 1, got.EpisodeCount)

	// Negative cache should short-circuit GetAnimeMetadata
	p2.negativeCache.SetT(GetAnimeMetadataCacheKey(metadata.AnilistPlatform, 999999), struct{}{}, 10*time.Minute)
	_, err = p2.GetAnimeMetadata(metadata.AnilistPlatform, 999999)
	require.Error(t, err)

	// ClearCache should clear memory, negative cache, and disk cache
	p2.ClearCache()
	_, statErr := os.Stat(filepath.Join(cacheDir, "animap"))
	require.True(t, os.IsNotExist(statErr))
	_, ok := p2.negativeCache.Get(GetAnimeMetadataCacheKey(metadata.AnilistPlatform, 999999))
	require.False(t, ok)
}
