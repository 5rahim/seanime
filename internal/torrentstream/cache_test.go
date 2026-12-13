package torrentstream

import (
	"os"
	"path/filepath"
	"seanime/internal/database/models"
	"seanime/internal/util"
	"testing"
	"time"

	"github.com/samber/mo"
	"github.com/stretchr/testify/require"
)

func newTestCacheClient(t *testing.T, downloadDir string) *Client {
	t.Helper()
	logger := util.NewLogger()
	repo := &Repository{
		logger: logger,
		settings: mo.Some(Settings{
			TorrentstreamSettings: models.TorrentstreamSettings{
				Enabled:     true,
				DownloadDir: downloadDir,
			},
		}),
	}
	return NewClient(repo)
}

func writeTestFile(t *testing.T, path string, data string) {
	t.Helper()
	require.NoError(t, os.MkdirAll(filepath.Dir(path), os.ModePerm))
	require.NoError(t, os.WriteFile(path, []byte(data), 0644))
}

func TestEpisodeCache_DefaultRetainsTwoEpisodesAcrossRestartAndEvictsThird(t *testing.T) {
	downloadDir := t.TempDir()
	client := newTestCacheClient(t, downloadDir)
	require.Equal(t, 2, client.maxCachedEpisodesLimit())

	hash1 := "1111111111111111111111111111111111111111"
	hash2 := "2222222222222222222222222222222222222222"
	hash3 := "3333333333333333333333333333333333333333"

	ep1Path := filepath.Join(downloadDir, hash1, "Show - 01.mkv")
	ep2Path := filepath.Join(downloadDir, hash2, "Show - 02.mkv")
	ep3Path := filepath.Join(downloadDir, hash3, "Show - 03.mkv")
	boltPath := filepath.Join(downloadDir, ".torrent.bolt.db")
	meta1Path := client.cachedMetainfoPath(downloadDir, hash1)
	meta2Path := client.cachedMetainfoPath(downloadDir, hash2)

	writeTestFile(t, boltPath, "bolt-db")
	writeTestFile(t, ep1Path, "episode-1-data")
	writeTestFile(t, meta1Path, "meta-1")
	client.recordCachedEpisodeWithProtection(hash1, "Show - 01.mkv", cacheRuntimeProtection{})

	writeTestFile(t, ep2Path, "episode-2-data")
	writeTestFile(t, meta2Path, "meta-2")
	client.recordCachedEpisodeWithProtection(hash2, "Show - 02.mkv", cacheRuntimeProtection{})

	// Simulate app restart/reset: a brand new Client initializes against the same DownloadDir
	restarted := newTestCacheClient(t, downloadDir)
	restarted.syncCacheOnStartup()

	require.FileExists(t, ep1Path, "episode 1 should survive restart when 2 episodes are cached")
	require.FileExists(t, ep2Path, "episode 2 should survive restart when 2 episodes are cached")
	require.FileExists(t, meta1Path)
	require.FileExists(t, meta2Path)
	require.FileExists(t, boltPath)

	// Re-watching episode 1 should refresh its recency without consuming an extra slot
	restarted.recordCachedEpisodeWithProtection(hash1, "Show - 01.mkv", cacheRuntimeProtection{})
	require.FileExists(t, ep1Path)
	require.FileExists(t, ep2Path)

	// Watching a 3rd episode should evict episode 2 (now oldest) and retain episodes 1 and 3
	writeTestFile(t, ep3Path, "episode-3-data")
	restarted.recordCachedEpisodeWithProtection(hash3, "Show - 03.mkv", cacheRuntimeProtection{})

	require.FileExists(t, ep1Path, "recently re-watched episode 1 should remain cached")
	require.NoDirExists(t, filepath.Join(downloadDir, hash2), "oldest episode 2 should be evicted when 3rd episode is cached")
	require.NoFileExists(t, meta2Path, "evicted episode metainfo should be cleaned up")
	require.FileExists(t, ep3Path, "newest episode 3 should be cached")
	require.FileExists(t, boltPath, "torrent piece completion db must never be removed")
}

func TestEpisodeCache_BatchTorrentPrunesEvictedVideoFilesWhenClosed(t *testing.T) {
	downloadDir := t.TempDir()
	client := newTestCacheClient(t, downloadDir)

	batchHash := "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	ep4 := filepath.Join(downloadDir, batchHash, "Show.S01", "Show.S01E04.mkv")
	ep5 := filepath.Join(downloadDir, batchHash, "Show.S01", "Show.S01E05.mkv")
	ep6 := filepath.Join(downloadDir, batchHash, "Show.S01", "Show.S01E06.mkv.part")
	subSidecar := filepath.Join(downloadDir, batchHash, "Show.S01", "Subs", "Show.S01E05.ass")

	writeTestFile(t, ep4, "ep4")
	writeTestFile(t, ep5, "ep5")
	writeTestFile(t, ep6, "ep6-partial")
	writeTestFile(t, subSidecar, "subtitle-data")

	// While batchHash is actively loaded in the torrent client, do not delete files under mmap
	loadedProtection := cacheRuntimeProtection{
		protectedHashes: map[string]bool{batchHash: true},
		loadedHashes:    map[string]bool{batchHash: true},
	}

	client.recordCachedEpisodeWithProtection(batchHash, "Show.S01/Show.S01E04.mkv", loadedProtection)
	client.recordCachedEpisodeWithProtection(batchHash, "Show.S01/Show.S01E05.mkv", loadedProtection)
	client.recordCachedEpisodeWithProtection(batchHash, "Show.S01/Show.S01E06.mkv", loadedProtection)

	require.FileExists(t, ep4, "evicted batch file deletion should defer while torrent is loaded")
	require.FileExists(t, ep5)
	require.FileExists(t, ep6)

	// After restart / client shutdown (no torrents loaded), startup sync prunes evicted E04
	// while retaining E05, partial E06, and non-video subtitle sidecars
	restarted := newTestCacheClient(t, downloadDir)
	restarted.syncCacheOnStartup()

	require.NoFileExists(t, ep4, "evicted batch episode should be removed once torrent is closed")
	require.FileExists(t, ep5, "second most recent batch episode should remain cached")
	require.FileExists(t, ep6, "most recent partial batch episode should remain cached")
	require.FileExists(t, subSidecar, "non-video sidecars in kept batch directory should be preserved")
}

func TestEpisodeCache_FirstRunAdoptsTwoMostRecentExistingEpisodes(t *testing.T) {
	downloadDir := t.TempDir()

	hashOld := "0000000000000000000000000000000000000001"
	hashMid := "0000000000000000000000000000000000000002"
	hashNew := "0000000000000000000000000000000000000003"

	epOld := filepath.Join(downloadDir, hashOld, "Old - 01.mkv")
	epMid := filepath.Join(downloadDir, hashMid, "Mid - 02.mkv")
	epNew := filepath.Join(downloadDir, hashNew, "New - 03.mkv")

	writeTestFile(t, epOld, "old")
	writeTestFile(t, epMid, "mid")
	writeTestFile(t, epNew, "new")

	now := time.Now()
	require.NoError(t, os.Chtimes(epOld, now.Add(-3*time.Hour), now.Add(-3*time.Hour)))
	require.NoError(t, os.Chtimes(epMid, now.Add(-2*time.Hour), now.Add(-2*time.Hour)))
	require.NoError(t, os.Chtimes(epNew, now.Add(-1*time.Hour), now.Add(-1*time.Hour)))

	// No .episode-cache.json exists yet; startup adopts top 2 and prunes the oldest 3rd
	client := newTestCacheClient(t, downloadDir)
	client.syncCacheOnStartup()

	require.NoDirExists(t, filepath.Join(downloadDir, hashOld))
	require.FileExists(t, epMid)
	require.FileExists(t, epNew)
	require.FileExists(t, filepath.Join(downloadDir, episodeCacheManifestName))
}

func TestEpisodeCache_ClearEpisodeCacheWipesOnlyTorrentCacheEntries(t *testing.T) {
	downloadDir := t.TempDir()
	client := newTestCacheClient(t, downloadDir)

	hash1 := "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
	ep1 := filepath.Join(downloadDir, hash1, "Ep1.mkv")
	boltPath := filepath.Join(downloadDir, ".torrent.bolt.db")
	unrelatedFile := filepath.Join(downloadDir, "keep-me.txt")

	writeTestFile(t, ep1, "ep1")
	writeTestFile(t, client.cachedMetainfoPath(downloadDir, hash1), "meta")
	writeTestFile(t, boltPath, "bolt")
	writeTestFile(t, unrelatedFile, "keep")

	client.recordCachedEpisodeWithProtection(hash1, "Ep1.mkv", cacheRuntimeProtection{})
	require.FileExists(t, filepath.Join(downloadDir, episodeCacheManifestName))

	client.clearEpisodeCache()

	require.NoDirExists(t, filepath.Join(downloadDir, hash1))
	require.NoDirExists(t, filepath.Join(downloadDir, episodeCacheMetainfoDir))
	require.NoFileExists(t, filepath.Join(downloadDir, episodeCacheManifestName))
	require.FileExists(t, boltPath)
	require.FileExists(t, unrelatedFile)
}
