package anilist

import (
	"encoding/json"
	"errors"
	"reflect"
	"testing"

	"github.com/rs/zerolog"
	"github.com/stretchr/testify/require"
)

func strPtr(v string) *string { return &v }
func boolPtr(v bool) *bool    { return &v }

func TestMergeCustomListNames(t *testing.T) {
	t.Run("preserves viewer order and appends non-duplicate raw collection custom lists", func(t *testing.T) {
		viewer := []string{"Recommendations", "Backlog", "  "}
		collection := &AnimeCollection{
			MediaListCollection: &AnimeCollection_MediaListCollection{
				Lists: []*AnimeCollection_MediaListCollection_Lists{
					{Name: strPtr("Watching"), IsCustomList: boolPtr(false)},
					{Name: strPtr("Backlog"), IsCustomList: boolPtr(true)},
					{Name: strPtr("Seasonal Picks"), IsCustomList: boolPtr(true)},
					{Name: strPtr("Completed"), IsCustomList: nil},
				},
			},
		}

		got := MergeCustomListNames(viewer, collection)
		want := []string{"Recommendations", "Backlog", "Seasonal Picks"}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("got %#v, want %#v", got, want)
		}
	})

	t.Run("returns non-nil empty slice when nothing present", func(t *testing.T) {
		got := MergeCustomListNames(nil, nil)
		if got == nil || len(got) != 0 {
			t.Fatalf("expected non-nil empty slice, got %#v", got)
		}
	})
}

func TestBuildSaveCustomListsRequestBody(t *testing.T) {
	t.Run("empty list serializes as [] not null and omits nil status", func(t *testing.T) {
		raw, err := buildSaveCustomListsRequestBody(12345, nil, nil)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}

		var decoded map[string]interface{}
		if err := json.Unmarshal(raw, &decoded); err != nil {
			t.Fatalf("unmarshal error: %v", err)
		}

		vars, ok := decoded["variables"].(map[string]interface{})
		if !ok {
			t.Fatalf("missing variables map: %#v", decoded)
		}
		customLists, ok := vars["customLists"].([]interface{})
		if !ok || customLists == nil || len(customLists) != 0 {
			t.Fatalf("expected non-null empty array for customLists, got %#v (ok=%v)", vars["customLists"], ok)
		}
		if _, hasStatus := vars["status"]; hasStatus {
			t.Fatalf("expected status to be omitted when nil, got %#v", vars["status"])
		}
	})

	t.Run("includes status when set and normalizes duplicates", func(t *testing.T) {
		planning := MediaListStatusPlanning
		raw, err := buildSaveCustomListsRequestBody(99, []string{" Backlog ", "Recommendations", "Backlog", ""}, &planning)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}

		var decoded struct {
			Variables struct {
				MediaID     int      `json:"mediaId"`
				CustomLists []string `json:"customLists"`
				Status      string   `json:"status"`
			} `json:"variables"`
		}
		if err := json.Unmarshal(raw, &decoded); err != nil {
			t.Fatalf("unmarshal error: %v", err)
		}

		if decoded.Variables.MediaID != 99 {
			t.Fatalf("got mediaId=%d, want 99", decoded.Variables.MediaID)
		}
		if decoded.Variables.Status != "PLANNING" {
			t.Fatalf("got status=%q, want PLANNING", decoded.Variables.Status)
		}
		wantLists := []string{"Backlog", "Recommendations"}
		if !reflect.DeepEqual(decoded.Variables.CustomLists, wantLists) {
			t.Fatalf("got customLists=%#v, want %#v", decoded.Variables.CustomLists, wantLists)
		}
	})
}

type customListClient struct {
	AnilistClient
	calls   []map[string]any
	replies []any
}

func (c *customListClient) CustomQuery(body []byte, _ *zerolog.Logger, token ...string) (any, error) {
	if len(token) != 1 || token[0] != "viewer" {
		return nil, errors.New("missing viewer credentials")
	}
	var req map[string]any
	if err := json.Unmarshal(body, &req); err != nil {
		return nil, err
	}
	c.calls = append(c.calls, req)
	if len(c.replies) == 0 {
		return nil, errors.New("unexpected request")
	}
	result := c.replies[0]
	c.replies = c.replies[1:]
	if err, ok := result.(error); ok {
		return nil, err
	}
	return result, nil
}

func customListResponse(names []string) any {
	return map[string]any{"Viewer": map[string]any{"mediaListOptions": map[string]any{
		"animeList": map[string]any{"customLists": names},
		"mangaList": map[string]any{"customLists": []string{"Books"}},
	}}}
}

func TestCreateAnimeCustomList(t *testing.T) {
	for _, existing := range [][]string{{}, {"Empty", "  Keep spacing  ", "Backlog"}} {
		want := append(existing, "Weekend")
		client := &customListClient{replies: []any{customListResponse(existing), customListResponse(want)}}
		got, err := CreateAnimeCustomList(client, nil, "viewer", " Weekend  ")
		require.NoError(t, err)
		require.Equal(t, want, got.Anime)
		require.Equal(t, []string{"Books"}, got.Manga)
		require.Len(t, client.calls, 2)
		require.Contains(t, client.calls[0]["query"], "GetViewerCustomLists")
		query := client.calls[1]["query"].(string)
		require.Contains(t, query, "UpdateUser(animeListOptions:")
		require.NotContains(t, query, "mangaListOptions:")
		require.NotContains(t, query, "SaveMediaListEntry")
		expected, err := json.Marshal(map[string]any{"lists": want})
		require.NoError(t, err)
		actual, err := json.Marshal(client.calls[1]["variables"])
		require.NoError(t, err)
		require.JSONEq(t, string(expected), string(actual))
	}
}

func TestCreateAnimeCustomListFailure(t *testing.T) {
	for _, tc := range []struct {
		label, name string
		replies     []any
		calls       int
	}{
		{"blank", "  ", nil, 0},
		{"duplicate", " BACKLOG ", []any{customListResponse([]string{"Backlog"})}, 1},
		{"missing viewer", "Test", []any{map[string]any{}}, 1},
		{"missing lists", "Test", []any{customListResponse(nil)}, 1},
		{"failed read", "Test", []any{errors.New("offline")}, 1},
		{"failed write", "Test", []any{customListResponse([]string{}), errors.New("rejected")}, 2},
		{"not confirmed", "Test", []any{customListResponse([]string{}), customListResponse([]string{})}, 2},
	} {
		t.Run(tc.label, func(t *testing.T) {
			client := &customListClient{replies: tc.replies}
			_, err := CreateAnimeCustomList(client, nil, "viewer", tc.name)
			require.Error(t, err)
			require.Len(t, client.calls, tc.calls)
		})
	}
}
