package manga_providers

import (
	"os"
	"path/filepath"
	"testing"

	hibikemanga "seanime/internal/extension/hibike/manga"

	"github.com/rs/zerolog"
	"github.com/stretchr/testify/require"
)

func TestLocalProviderScansMultipleDirectories(t *testing.T) {
	rootA := t.TempDir()
	rootB := t.TempDir()
	missing := filepath.Join(t.TempDir(), "missing")

	require.NoError(t, os.MkdirAll(filepath.Join(rootA, "Alpha", "Chapter 1"), 0755))
	require.NoError(t, os.WriteFile(filepath.Join(rootA, "Alpha", "Chapter 1", "001.jpg"), []byte("x"), 0644))
	require.NoError(t, os.MkdirAll(filepath.Join(rootB, "Beta", "Chapter 2"), 0755))
	require.NoError(t, os.WriteFile(filepath.Join(rootB, "Beta", "Chapter 2", "001.jpg"), []byte("x"), 0644))

	logger := zerolog.Nop()
	local := NewLocal(rootA, &logger).(*Local)
	local.SetSourceDirectories([]string{rootA, rootB, missing})

	results, err := local.Search(hibikemanga.SearchOptions{})
	require.NoError(t, err)
	require.Len(t, results, 2)

	chapters, err := local.FindChapters("Beta")
	require.NoError(t, err)
	require.Len(t, chapters, 1)
	require.Equal(t, "2", chapters[0].Chapter)

	pages, err := local.FindChapterPages(chapters[0].ID)
	require.NoError(t, err)
	require.Len(t, pages, 1)
}

func TestLocalProviderToleratesUnavailableDirectories(t *testing.T) {
	missing := filepath.Join(t.TempDir(), "missing")

	logger := zerolog.Nop()
	local := NewLocal(missing, &logger).(*Local)
	local.SetSourceDirectories([]string{missing})

	results, err := local.Search(hibikemanga.SearchOptions{})
	require.NoError(t, err)
	require.Empty(t, results)
}
