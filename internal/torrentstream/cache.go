package torrentstream

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/anacrolix/torrent"
	"github.com/anacrolix/torrent/metainfo"
)

const (
	defaultMaxCachedEpisodes = 2
	episodeCacheManifestName = ".episode-cache.json"
	episodeCacheMetainfoDir  = ".metainfo"
)

type cachedEpisodeEntry struct {
	InfoHash     string `json:"infoHash"`
	FilePath     string `json:"filePath"`
	LastAccessed int64  `json:"lastAccessed"`
}

type episodeCacheManifest struct {
	Version int                  `json:"version"`
	Entries []cachedEpisodeEntry `json:"entries"`
}

type cacheRuntimeProtection struct {
	protectedEntries []cachedEpisodeEntry
	protectedHashes  map[string]bool
	loadedHashes     map[string]bool
}

func (c *Client) maxCachedEpisodesLimit() int {
	if c.maxCachedEpisodes > 0 {
		return c.maxCachedEpisodes
	}
	return defaultMaxCachedEpisodes
}

func normalizeCacheInfoHash(h string) string {
	return strings.ToLower(strings.TrimSpace(h))
}

func normalizeCacheFilePath(p string) string {
	p = strings.TrimSpace(p)
	if p == "" {
		return ""
	}
	return filepath.ToSlash(filepath.Clean(filepath.FromSlash(p)))
}

func isHexInfoHash(name string) bool {
	if len(name) != 40 {
		return false
	}
	for i := 0; i < len(name); i++ {
		ch := name[i]
		isDigit := ch >= '0' && ch <= '9'
		isLower := ch >= 'a' && ch <= 'f'
		isUpper := ch >= 'A' && ch <= 'F'
		if !isDigit && !isLower && !isUpper {
			return false
		}
	}
	return true
}

func stripPartSuffix(p string) (string, bool) {
	if strings.HasSuffix(p, ".part") {
		return strings.TrimSuffix(p, ".part"), true
	}
	return p, false
}

func (c *Client) cacheDownloadDir() (string, bool) {
	if c == nil || c.repository == nil || c.repository.settings.IsAbsent() {
		return "", false
	}
	dir := strings.TrimSpace(c.repository.settings.MustGet().DownloadDir)
	if dir == "" {
		return "", false
	}
	return dir, true
}

func (c *Client) cachedMetainfoPath(downloadDir, infoHashHex string) string {
	return filepath.Join(downloadDir, episodeCacheMetainfoDir, normalizeCacheInfoHash(infoHashHex)+".torrent")
}

func (c *Client) saveCachedMetainfo(t *torrent.Torrent) {
	if t == nil || t.Info() == nil {
		return
	}
	downloadDir, ok := c.cacheDownloadDir()
	if !ok {
		return
	}

	infoHashHex := normalizeCacheInfoHash(t.InfoHash().HexString())
	if !isHexInfoHash(infoHashHex) {
		return
	}

	metaPath := c.cachedMetainfoPath(downloadDir, infoHashHex)
	if info, err := os.Stat(metaPath); err == nil && !info.IsDir() && info.Size() > 0 {
		return
	}

	if err := os.MkdirAll(filepath.Dir(metaPath), os.ModePerm); err != nil {
		return
	}

	mi := t.Metainfo()
	if len(mi.InfoBytes) == 0 {
		return
	}

	tmpPath := metaPath + ".tmp"
	f, err := os.Create(tmpPath)
	if err != nil {
		return
	}
	writeErr := mi.Write(f)
	closeErr := f.Close()
	if writeErr != nil || closeErr != nil {
		_ = os.Remove(tmpPath)
		return
	}
	if err := os.Rename(tmpPath, metaPath); err != nil {
		_ = os.Remove(tmpPath)
	}
}

func (c *Client) removeCachedMetainfoLocked(downloadDir, infoHashHex string) {
	if downloadDir == "" || !isHexInfoHash(infoHashHex) {
		return
	}
	_ = os.Remove(c.cachedMetainfoPath(downloadDir, infoHashHex))
}

func (c *Client) collectRuntimeProtection(extraKeep ...metainfo.Hash) cacheRuntimeProtection {
	ret := cacheRuntimeProtection{
		protectedEntries: make([]cachedEpisodeEntry, 0, 2),
		protectedHashes:  make(map[string]bool),
		loadedHashes:     make(map[string]bool),
	}

	for _, hash := range extraKeep {
		h := normalizeCacheInfoHash(hash.HexString())
		if isHexInfoHash(h) {
			ret.protectedHashes[h] = true
		}
	}

	if c.currentTorrent.IsPresent() {
		ct := c.currentTorrent.MustGet()
		h := normalizeCacheInfoHash(ct.InfoHash().HexString())
		ret.protectedHashes[h] = true
		if c.currentFile.IsPresent() {
			ret.protectedEntries = append(ret.protectedEntries, cachedEpisodeEntry{
				InfoHash: h,
				FilePath: normalizeCacheFilePath(c.currentFile.MustGet().Path()),
			})
		}
	}

	if c.repository != nil {
		if prepared, ok := c.repository.preloadedStream.Get(); ok && prepared.Torrent != nil {
			h := normalizeCacheInfoHash(prepared.Torrent.InfoHash().HexString())
			ret.protectedHashes[h] = true
			if prepared.File != nil {
				ret.protectedEntries = append(ret.protectedEntries, cachedEpisodeEntry{
					InfoHash: h,
					FilePath: normalizeCacheFilePath(prepared.File.Path()),
				})
			}
		}

		c.repository.previewTorrentMu.Lock()
		if c.repository.previewTorrent != nil {
			h := normalizeCacheInfoHash(c.repository.previewTorrent.InfoHash().HexString())
			ret.protectedHashes[h] = true
		}
		c.repository.previewTorrentMu.Unlock()
	}

	if c.torrentClient.IsPresent() {
		for _, t := range c.torrentClient.MustGet().Torrents() {
			h := normalizeCacheInfoHash(t.InfoHash().HexString())
			ret.loadedHashes[h] = true
		}
	}

	return ret
}

func (c *Client) ensureCacheLoadedLocked(downloadDir string) {
	if c.cacheLoadedDir == downloadDir {
		return
	}

	manifestPath := filepath.Join(downloadDir, episodeCacheManifestName)
	data, err := os.ReadFile(manifestPath)
	if err == nil {
		var manifest episodeCacheManifest
		if jsonErr := json.Unmarshal(data, &manifest); jsonErr == nil {
			c.cachedEpisodes = normalizeCachedEntries(manifest.Entries)
			c.cacheLoadedDir = downloadDir
			return
		}
	}

	// First run (or unreadable manifest): adopt up to maxCachedEpisodes most recent
	// existing cached episodes already on disk so restarts don't immediately wipe them.
	c.cachedEpisodes = adoptExistingCachedEpisodes(downloadDir, c.maxCachedEpisodesLimit())
	c.cacheLoadedDir = downloadDir
	c.saveCacheManifestLocked(downloadDir)
}

func normalizeCachedEntries(entries []cachedEpisodeEntry) []cachedEpisodeEntry {
	if len(entries) == 0 {
		return nil
	}
	sorted := make([]cachedEpisodeEntry, 0, len(entries))
	for _, entry := range entries {
		h := normalizeCacheInfoHash(entry.InfoHash)
		if !isHexInfoHash(h) {
			continue
		}
		sorted = append(sorted, cachedEpisodeEntry{
			InfoHash:     h,
			FilePath:     normalizeCacheFilePath(entry.FilePath),
			LastAccessed: entry.LastAccessed,
		})
	}
	sort.SliceStable(sorted, func(i, j int) bool {
		return sorted[i].LastAccessed > sorted[j].LastAccessed
	})

	seen := make(map[string]bool, len(sorted))
	deduped := make([]cachedEpisodeEntry, 0, len(sorted))
	for _, entry := range sorted {
		key := entry.InfoHash + "|" + entry.FilePath
		if seen[key] {
			continue
		}
		seen[key] = true
		deduped = append(deduped, entry)
	}
	return deduped
}

type adoptedCandidate struct {
	entry     cachedEpisodeEntry
	completed bool
}

func adoptExistingCachedEpisodes(downloadDir string, limit int) []cachedEpisodeEntry {
	dirEntries, err := os.ReadDir(downloadDir)
	if err != nil {
		return nil
	}

	candidates := make([]adoptedCandidate, 0)
	for _, entry := range dirEntries {
		if !entry.IsDir() || !isHexInfoHash(entry.Name()) {
			continue
		}
		infoHash := normalizeCacheInfoHash(entry.Name())
		torrentRoot := filepath.Join(downloadDir, entry.Name())

		foundInDir := make(map[string]adoptedCandidate)
		_ = filepath.WalkDir(torrentRoot, func(p string, d fs.DirEntry, walkErr error) error {
			if walkErr != nil || d.IsDir() {
				return nil
			}
			rel, relErr := filepath.Rel(torrentRoot, p)
			if relErr != nil {
				return nil
			}
			relSlash := normalizeCacheFilePath(rel)
			logicalPath, isPart := stripPartSuffix(relSlash)
			if !isPlayableVideoFile(logicalPath) {
				return nil
			}
			info, statErr := d.Info()
			if statErr != nil || info.Size() == 0 {
				return nil
			}

			cand := adoptedCandidate{
				entry: cachedEpisodeEntry{
					InfoHash:     infoHash,
					FilePath:     logicalPath,
					LastAccessed: info.ModTime().UnixNano(),
				},
				completed: !isPart,
			}
			prev, exists := foundInDir[logicalPath]
			if !exists || (cand.completed && !prev.completed) || (cand.completed == prev.completed && cand.entry.LastAccessed > prev.entry.LastAccessed) {
				foundInDir[logicalPath] = cand
			}
			return nil
		})

		for _, cand := range foundInDir {
			candidates = append(candidates, cand)
		}
	}

	sort.Slice(candidates, func(i, j int) bool {
		if candidates[i].completed != candidates[j].completed {
			return candidates[i].completed
		}
		if candidates[i].entry.LastAccessed != candidates[j].entry.LastAccessed {
			return candidates[i].entry.LastAccessed > candidates[j].entry.LastAccessed
		}
		if candidates[i].entry.InfoHash != candidates[j].entry.InfoHash {
			return candidates[i].entry.InfoHash < candidates[j].entry.InfoHash
		}
		return candidates[i].entry.FilePath < candidates[j].entry.FilePath
	})

	if limit > 0 && len(candidates) > limit {
		candidates = candidates[:limit]
	}

	ret := make([]cachedEpisodeEntry, 0, len(candidates))
	for _, cand := range candidates {
		ret = append(ret, cand.entry)
	}
	return ret
}

func (c *Client) saveCacheManifestLocked(downloadDir string) {
	if downloadDir == "" {
		return
	}
	manifest := episodeCacheManifest{
		Version: 1,
		Entries: c.cachedEpisodes,
	}
	data, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return
	}
	manifestPath := filepath.Join(downloadDir, episodeCacheManifestName)
	tmpPath := manifestPath + ".tmp"
	if err := os.WriteFile(tmpPath, data, 0644); err != nil {
		return
	}
	if err := os.Rename(tmpPath, manifestPath); err != nil {
		_ = os.Remove(tmpPath)
	}
}

func cachedEntryExistsOnDisk(downloadDir string, entry cachedEpisodeEntry) bool {
	torrentDir := filepath.Join(downloadDir, entry.InfoHash)
	if info, err := os.Stat(torrentDir); err != nil || !info.IsDir() {
		return false
	}
	if entry.FilePath == "" {
		return true
	}
	fullPath := filepath.Join(torrentDir, filepath.FromSlash(entry.FilePath))
	if info, err := os.Stat(fullPath); err == nil && !info.IsDir() {
		return true
	}
	if info, err := os.Stat(fullPath + ".part"); err == nil && !info.IsDir() {
		return true
	}
	return false
}

// syncCacheOnStartup loads the persisted episode cache (keeping up to maxCachedEpisodes)
// and prunes older cached torrent directories / evicted batch episode files on disk.
func (c *Client) syncCacheOnStartup() {
	downloadDir, ok := c.cacheDownloadDir()
	if !ok {
		return
	}

	c.cacheMu.Lock()
	defer c.cacheMu.Unlock()

	c.cacheLoadedDir = ""
	c.ensureCacheLoadedLocked(downloadDir)

	// Drop manifest entries whose files were already removed externally
	existing := make([]cachedEpisodeEntry, 0, len(c.cachedEpisodes))
	for _, entry := range c.cachedEpisodes {
		if cachedEntryExistsOnDisk(downloadDir, entry) {
			existing = append(existing, entry)
		}
	}

	limit := c.maxCachedEpisodesLimit()
	if len(existing) > limit {
		existing = existing[:limit]
	}
	c.cachedEpisodes = existing
	c.saveCacheManifestLocked(downloadDir)

	c.pruneDiskCacheLocked(downloadDir, cacheRuntimeProtection{})
}

// recordCachedEpisode registers a played episode in the LRU cache (keeping the most recent
// maxCachedEpisodes episodes) and prunes any evicted files that are not currently active.
func (c *Client) recordCachedEpisode(t *torrent.Torrent, file *torrent.File) {
	if t == nil || file == nil {
		return
	}
	c.saveCachedMetainfo(t)
	protection := c.collectRuntimeProtection(t.InfoHash())
	c.recordCachedEpisodeWithProtection(t.InfoHash().HexString(), file.Path(), protection)
}

func (c *Client) recordCachedEpisodeWithProtection(infoHashHex, filePath string, protection cacheRuntimeProtection) {
	downloadDir, ok := c.cacheDownloadDir()
	if !ok {
		return
	}
	h := normalizeCacheInfoHash(infoHashHex)
	fp := normalizeCacheFilePath(filePath)
	if !isHexInfoHash(h) {
		return
	}

	c.cacheMu.Lock()
	defer c.cacheMu.Unlock()

	c.ensureCacheLoadedLocked(downloadDir)

	now := time.Now().UnixNano()
	if len(c.cachedEpisodes) > 0 && now <= c.cachedEpisodes[0].LastAccessed {
		now = c.cachedEpisodes[0].LastAccessed + 1
	}

	updated := make([]cachedEpisodeEntry, 0, len(c.cachedEpisodes)+1)
	updated = append(updated, cachedEpisodeEntry{
		InfoHash:     h,
		FilePath:     fp,
		LastAccessed: now,
	})
	for _, entry := range c.cachedEpisodes {
		if entry.InfoHash == h && (entry.FilePath == fp || entry.FilePath == "") {
			continue
		}
		updated = append(updated, entry)
	}

	limit := c.maxCachedEpisodesLimit()
	if len(updated) > limit {
		updated = updated[:limit]
	}

	c.cachedEpisodes = updated
	c.saveCacheManifestLocked(downloadDir)
	c.pruneDiskCacheLocked(downloadDir, protection)
}

func (c *Client) isInfoHashCached(infoHash metainfo.Hash) bool {
	downloadDir, ok := c.cacheDownloadDir()
	if !ok {
		return false
	}
	h := normalizeCacheInfoHash(infoHash.HexString())

	c.cacheMu.Lock()
	defer c.cacheMu.Unlock()

	c.ensureCacheLoadedLocked(downloadDir)
	for _, entry := range c.cachedEpisodes {
		if entry.InfoHash == h {
			return true
		}
	}
	return false
}

func (c *Client) pruneEpisodeCache(extraKeep ...metainfo.Hash) {
	downloadDir, ok := c.cacheDownloadDir()
	if !ok {
		return
	}
	protection := c.collectRuntimeProtection(extraKeep...)
	c.cacheMu.Lock()
	defer c.cacheMu.Unlock()

	c.ensureCacheLoadedLocked(downloadDir)
	c.pruneDiskCacheLocked(downloadDir, protection)
}

func (c *Client) pruneEpisodeCacheWithoutActive() {
	downloadDir, ok := c.cacheDownloadDir()
	if !ok {
		return
	}
	c.cacheMu.Lock()
	defer c.cacheMu.Unlock()

	c.ensureCacheLoadedLocked(downloadDir)
	c.pruneDiskCacheLocked(downloadDir, cacheRuntimeProtection{})
}

func (c *Client) clearEpisodeCache() {
	downloadDir, ok := c.cacheDownloadDir()
	if !ok {
		return
	}

	c.cacheMu.Lock()
	defer c.cacheMu.Unlock()

	c.cachedEpisodes = nil
	c.cacheLoadedDir = downloadDir
	_ = os.Remove(filepath.Join(downloadDir, episodeCacheManifestName))
	_ = os.RemoveAll(filepath.Join(downloadDir, episodeCacheMetainfoDir))

	if entries, err := os.ReadDir(downloadDir); err == nil {
		for _, entry := range entries {
			if entry.IsDir() && isHexInfoHash(entry.Name()) {
				_ = os.RemoveAll(filepath.Join(downloadDir, entry.Name()))
			}
		}
	}
}

func (c *Client) pruneDiskCacheLocked(downloadDir string, protection cacheRuntimeProtection) {
	keptHashes := make(map[string]bool)
	keptFilesByHash := make(map[string]map[string]bool)
	keepWholeHash := make(map[string]bool)

	addKeptEntry := func(entry cachedEpisodeEntry) {
		h := normalizeCacheInfoHash(entry.InfoHash)
		if !isHexInfoHash(h) {
			return
		}
		keptHashes[h] = true
		fp := normalizeCacheFilePath(entry.FilePath)
		if fp == "" {
			keepWholeHash[h] = true
			return
		}
		if keptFilesByHash[h] == nil {
			keptFilesByHash[h] = make(map[string]bool)
		}
		keptFilesByHash[h][fp] = true
	}

	for _, entry := range c.cachedEpisodes {
		addKeptEntry(entry)
	}
	for _, entry := range protection.protectedEntries {
		addKeptEntry(entry)
	}

	entries, err := os.ReadDir(downloadDir)
	if err == nil {
		for _, entry := range entries {
			if !entry.IsDir() || !isHexInfoHash(entry.Name()) {
				continue
			}
			h := normalizeCacheInfoHash(entry.Name())
			torrentDir := filepath.Join(downloadDir, entry.Name())

			if !keptHashes[h] && !protection.protectedHashes[h] {
				if protection.loadedHashes[h] {
					continue
				}
				if rmErr := os.RemoveAll(torrentDir); rmErr != nil && c.repository != nil && c.repository.logger != nil {
					c.repository.logger.Warn().Err(rmErr).Str("path", torrentDir).Msg("torrentstream: Failed to prune evicted torrent cache directory")
				}
				c.removeCachedMetainfoLocked(downloadDir, h)
				continue
			}

			// For a kept batch torrent directory that is not currently loaded in the torrent client,
			// prune evicted video files while keeping retained episode files and non-video sidecars.
			if keptHashes[h] && !keepWholeHash[h] && !protection.protectedHashes[h] && !protection.loadedHashes[h] {
				c.pruneEvictedBatchVideoFilesLocked(torrentDir, keptFilesByHash[h])
			}
		}
	}

	// Clean up orphaned cached metainfo files
	metaDir := filepath.Join(downloadDir, episodeCacheMetainfoDir)
	if metaEntries, metaErr := os.ReadDir(metaDir); metaErr == nil {
		for _, me := range metaEntries {
			if me.IsDir() {
				continue
			}
			name := me.Name()
			if !strings.HasSuffix(name, ".torrent") {
				continue
			}
			h := normalizeCacheInfoHash(strings.TrimSuffix(name, ".torrent"))
			if isHexInfoHash(h) && !keptHashes[h] && !protection.protectedHashes[h] {
				_ = os.Remove(filepath.Join(metaDir, name))
			}
		}
	}
}

func (c *Client) pruneEvictedBatchVideoFilesLocked(torrentDir string, keptFiles map[string]bool) {
	if len(keptFiles) == 0 {
		return
	}

	var subdirs []string
	_ = filepath.WalkDir(torrentDir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			if p != torrentDir {
				subdirs = append(subdirs, p)
			}
			return nil
		}
		rel, relErr := filepath.Rel(torrentDir, p)
		if relErr != nil {
			return nil
		}
		relSlash := normalizeCacheFilePath(rel)
		logicalPath, _ := stripPartSuffix(relSlash)
		if keptFiles[logicalPath] {
			return nil
		}
		if isPlayableVideoFile(logicalPath) {
			if rmErr := os.Remove(p); rmErr != nil && c.repository != nil && c.repository.logger != nil {
				c.repository.logger.Debug().Err(rmErr).Str("path", p).Msg("torrentstream: Deferred pruning evicted batch file")
			}
		}
		return nil
	})

	// Clean up any empty subdirectories from deepest to shallowest
	sort.Slice(subdirs, func(i, j int) bool {
		return len(subdirs[i]) > len(subdirs[j])
	})
	for _, dir := range subdirs {
		if items, err := os.ReadDir(dir); err == nil && len(items) == 0 {
			_ = os.Remove(dir)
		}
	}
}
