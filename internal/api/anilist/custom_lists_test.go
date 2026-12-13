package anilist

import (
	"encoding/json"
	"reflect"
	"testing"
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
