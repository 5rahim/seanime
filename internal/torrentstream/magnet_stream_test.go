package torrentstream

import (
	hibiketorrent "seanime/internal/extension/hibike/torrent"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNormalizeMagnetURI(t *testing.T) {
	m, err := normalizeMagnetURI("  magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=Test  ")
	require.NoError(t, err)
	require.Equal(t, "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=Test", m)

	_, err = normalizeMagnetURI("https://example.com/file.torrent")
	require.Error(t, err)

	_, err = normalizeMagnetURI("")
	require.Error(t, err)
}

func TestIsPlayableVideoFile(t *testing.T) {
	require.True(t, isPlayableVideoFile("Folder/[SubsPlease] Show - 01.mkv"))
	require.True(t, isPlayableVideoFile("movie.MP4"))
	require.True(t, isPlayableVideoFile("clip.webm"))
	require.False(t, isPlayableVideoFile("readme.txt"))
	require.False(t, isPlayableVideoFile("subs/en.ass"))
	require.False(t, isPlayableVideoFile("cover.jpg"))
}

func TestResolveBatchHistoryFileIndex(t *testing.T) {
	files := &hibiketorrent.BatchEpisodeFiles{
		Current:              4,
		CurrentEpisodeNumber: 5,
		CurrentAniDBEpisode:  "5",
		Files: []*hibiketorrent.AnimeTorrentFile{
			{Index: 0, Name: "Fool.Night.S01E01.mkv", EpisodeNumber: 1},
			{Index: 4, Name: "Fool.Night.S01E05.mkv", EpisodeNumber: 5},
			{Index: 5, Name: "Fool.Night.S01E06.mkv", EpisodeNumber: 6},
			{Index: 11, Name: "Fool.Night.S01E12.mkv", EpisodeNumber: 12},
		},
	}

	idx, updated := resolveBatchHistoryFileIndex(files, 6, "6")
	require.NotNil(t, idx)
	require.Equal(t, 5, *idx)
	require.NotNil(t, updated)
	require.Equal(t, 5, updated.Current)
	require.Equal(t, 6, updated.CurrentEpisodeNumber)
	require.Equal(t, "6", updated.CurrentAniDBEpisode)

	// Missing episode returns nil index so caller falls back cleanly.
	idxMissing, _ := resolveBatchHistoryFileIndex(files, 13, "13")
	require.Nil(t, idxMissing)
}
