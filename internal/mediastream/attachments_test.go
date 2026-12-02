package mediastream

import (
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestResolveCacheFile(t *testing.T) {
	base := t.TempDir()

	got, err := resolveCacheFile(base, "subs/01.vtt")
	require.NoError(t, err)
	require.Equal(t, filepath.Join(base, "subs", "01.vtt"), got)

	for _, bad := range []string{"", "..", "../etc/passwd", "subs/../../etc/passwd"} {
		_, err := resolveCacheFile(base, bad)
		require.Error(t, err, bad)
	}
}
