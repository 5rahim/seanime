package plugin

import (
	"seanime/internal/events"
	"testing"

	"github.com/stretchr/testify/require"
)

type captureWSEventManager struct {
	events.MockWSEventManager
	sent []capturedWSEvent
}

type capturedWSEvent struct {
	eventType string
	payload   interface{}
}

func (m *captureWSEventManager) SendEvent(t string, payload interface{}) {
	m.sent = append(m.sent, capturedWSEvent{eventType: t, payload: payload})
}

func TestParseNotInterestedPluginData(t *testing.T) {
	raw := []byte(`{
		"anime-not-interested-v1": {
			"version": 1,
			"enabled": true,
			"hide": true,
			"interestedFirst": true,
			"entries": {
				"200": {"id": 200, "title": "B", "status": "interested", "markedAt": 1},
				"50": {"id": 50, "title": "A", "status": "interested", "markedAt": 2},
				"300": {"id": 300, "title": "C", "status": "not-interested", "markedAt": 3},
				"10": {"id": 10, "title": "D", "markedAt": 4},
				"bad": {"id": 0, "title": "Invalid", "status": "not-interested"}
			}
		}
	}`)

	state := ParseNotInterestedPluginData(raw, true)
	require.True(t, state.Active)
	require.True(t, state.Enabled)
	require.True(t, state.Hide)
	require.True(t, state.InterestedFirst)
	require.Equal(t, []int{50, 200}, state.InterestedIDs)
	require.Equal(t, []int{10, 300}, state.NotInterestedIDs)

	inactive := ParseNotInterestedPluginData(raw, false)
	require.False(t, inactive.Active)
	require.False(t, inactive.Enabled)
	require.Empty(t, inactive.InterestedIDs)
	require.Empty(t, inactive.NotInterestedIDs)
}

func TestStorageBroadcastsNotInterestedStateUpdate(t *testing.T) {
	appCtx, logger := newStorageTestAppContext(t)
	t.Cleanup(func() {
		if db, ok := appCtx.Database().Get(); ok {
			if sqlDB, err := db.Gorm().DB(); err == nil {
				_ = sqlDB.Close()
			}
		}
	})
	ws := &captureWSEventManager{}
	appCtx.SetModulesPartial(AppContextModules{WSEventManager: ws})

	storage, _, _ := bindTestStorage(t, appCtx, logger, NotInterestedPluginID)

	err := storage.Set(NotInterestedStorageKey, map[string]interface{}{
		"version":         1,
		"enabled":         true,
		"hide":            true,
		"interestedFirst": true,
		"entries": map[string]interface{}{
			"101": map[string]interface{}{"id": 101, "title": "One", "status": "interested"},
			"202": map[string]interface{}{"id": 202, "title": "Two", "status": "not-interested"},
		},
	})
	require.NoError(t, err)
	require.Len(t, ws.sent, 1)
	require.Equal(t, events.NotInterestedStateUpdated, ws.sent[0].eventType)

	state, ok := ws.sent[0].payload.(*NotInterestedState)
	require.True(t, ok)
	require.True(t, state.Active)
	require.True(t, state.Enabled)
	require.True(t, state.Hide)
	require.True(t, state.InterestedFirst)
	require.Equal(t, []int{101}, state.InterestedIDs)
	require.Equal(t, []int{202}, state.NotInterestedIDs)

	// Unrelated plugin should not broadcast Not Interested events.
	otherStorage, _, _ := bindTestStorage(t, appCtx, logger, "other-plugin")
	require.NoError(t, otherStorage.Set("foo", "bar"))
	require.Len(t, ws.sent, 1)
}
