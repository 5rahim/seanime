package handlers

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/labstack/echo/v4"
	"github.com/rs/zerolog"
	"seanime/internal/api/anilist"
)

type studioSnapshot struct {
	Updated time.Time                 `json:"updated"`
	Studios []anilist.DirectoryStudio `json:"studios,omitempty"`
}

type studioDirectoryState struct {
	mu          sync.Mutex
	initialized bool
	snapshot    studioSnapshot
	building    bool
	completed   int
	lastFailure time.Time
}

func (h *Handler) HandleStudioDirectory(c echo.Context) error {
	d := &h.studioDirectory
	client := h.App.AnilistPlatformRef.Get().GetAnilistClient()
	path := filepath.Join(client.GetCacheDir(), "studio-directory-v3.json")
	d.mu.Lock()
	if !d.initialized {
		d.initialized = true
		if raw, err := os.ReadFile(path); err == nil {
			var cached studioSnapshot
			if json.Unmarshal(raw, &cached) == nil && len(cached.Studios) > 0 && !cached.Updated.IsZero() {
				d.snapshot = cached
			}
		}
	}
	failed := time.Since(d.lastFailure) < time.Minute
	if !d.building && !failed && time.Since(d.snapshot.Updated) > 24*time.Hour {
		d.building = true
		d.completed = 0
		go d.refresh(client, h.App.Logger, path)
	}
	response := struct {
		studioSnapshot
		Building  bool `json:"building"`
		Completed int  `json:"completed"`
		Failed    bool `json:"failed"`
	}{d.snapshot, d.building, d.completed, failed}
	d.mu.Unlock()
	return h.RespondWithData(c, response)
}

func (d *studioDirectoryState) refresh(client anilist.AnilistClient, logger *zerolog.Logger, path string) {
	rows, err := anilist.BuildStudioDirectory(client, logger, func(completed int) {
		d.mu.Lock()
		d.completed = completed
		d.mu.Unlock()
		// Leave part of the AniList request budget available for interactive searches.
		time.Sleep(3 * time.Second)
	})
	d.mu.Lock()
	defer d.mu.Unlock()
	d.building = false
	if err != nil || len(rows) == 0 {
		d.lastFailure = time.Now()
		logger.Warn().Err(err).Msg("Could not refresh studio directory")
		return
	}
	d.snapshot = studioSnapshot{time.Now().UTC(), rows}
	// Only replace a complete snapshot. Failed refreshes can keep serving yesterday's rankings.
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		logger.Warn().Err(err).Msg("Could not create studio directory cache")
		return
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), "studio-directory-*.tmp")
	if err == nil {
		defer os.Remove(tmp.Name())
		err = json.NewEncoder(tmp).Encode(d.snapshot)
		closeErr := tmp.Close()
		if err == nil {
			err = closeErr
		}
		if err == nil {
			err = os.Rename(tmp.Name(), path)
		}
	}
	if err != nil {
		logger.Warn().Err(err).Msg("Could not cache studio directory")
	}
}
