package anilist

import (
	"errors"
	"strings"

	"github.com/goccy/go-json"
	"github.com/rs/zerolog"
)

// UserCustomLists holds the user's configured custom list names on AniList.
type UserCustomLists struct {
	Anime []string `json:"anime"`
	Manga []string `json:"manga"`
}

const getViewerCustomListsQuery = `
query GetViewerCustomLists {
	Viewer {
		mediaListOptions {
			animeList {
				customLists
			}
			mangaList {
				customLists
			}
		}
	}
}`

const createAnimeCustomListMutation = `
mutation CreateAnimeCustomList($lists: [String]!) {
    Viewer: UpdateUser(animeListOptions: { customLists: $lists }) {
        mediaListOptions {
            animeList { customLists }
            mangaList { customLists }
        }
    }
}`

const saveMediaListCustomListsMutation = `
mutation SaveMediaListCustomLists($mediaId: Int, $customLists: [String], $status: MediaListStatus) {
	SaveMediaListEntry(mediaId: $mediaId, customLists: $customLists, status: $status) {
		id
		status
		customLists
	}
}`

type viewerCustomListsData struct {
	Viewer *struct {
		MediaListOptions *struct {
			AnimeList *struct {
				CustomLists []string `json:"customLists"`
			} `json:"animeList"`
			MangaList *struct {
				CustomLists []string `json:"customLists"`
			} `json:"mangaList"`
		} `json:"mediaListOptions"`
	} `json:"Viewer"`
}

// normalizeCustomLists trims whitespace, drops empties, deduplicates preserving order,
// and always returns a non-nil slice so JSON marshaling produces [] rather than null.
func normalizeCustomLists(lists []string) []string {
	out := make([]string, 0, len(lists))
	seen := make(map[string]struct{}, len(lists))
	for _, raw := range lists {
		name := strings.TrimSpace(raw)
		if name == "" {
			continue
		}
		if _, ok := seen[name]; ok {
			continue
		}
		seen[name] = struct{}{}
		out = append(out, name)
	}
	return out
}

func decodeCustomQueryData(data interface{}, out interface{}) error {
	bytes, err := json.Marshal(data)
	if err != nil {
		return err
	}
	return json.Unmarshal(bytes, out)
}

func buildSaveCustomListsRequestBody(mediaID int, customLists []string, status *MediaListStatus) ([]byte, error) {
	variables := map[string]interface{}{
		"mediaId":     mediaID,
		"customLists": normalizeCustomLists(customLists),
	}
	if status != nil && *status != "" {
		variables["status"] = string(*status)
	}

	return json.Marshal(map[string]interface{}{
		"query":     saveMediaListCustomListsMutation,
		"variables": variables,
	})
}

// GetViewerCustomLists fetches all configured anime and manga custom list names for the authenticated user,
// including lists that currently contain zero entries.
func GetViewerCustomLists(client AnilistClient, logger *zerolog.Logger, token string) (*UserCustomLists, error) {
	return queryViewerLists(client, logger, token, getViewerCustomListsQuery, nil)
}

func queryViewerLists(client AnilistClient, logger *zerolog.Logger, token, query string, variables map[string]any) (*UserCustomLists, error) {
	if client == nil {
		return nil, errors.New("anilist client is nil")
	}
	body := map[string]any{"query": query}
	if variables != nil {
		body["variables"] = variables
	}
	reqBody, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	data, err := client.CustomQuery(reqBody, logger, token)
	if err != nil {
		return nil, err
	}
	var parsed viewerCustomListsData
	if err := decodeCustomQueryData(data, &parsed); err != nil {
		return nil, err
	}
	if parsed.Viewer == nil || parsed.Viewer.MediaListOptions == nil {
		return nil, errors.New("AniList did not return your list settings")
	}
	options := parsed.Viewer.MediaListOptions
	if options.AnimeList == nil || options.AnimeList.CustomLists == nil {
		return nil, errors.New("AniList did not return your anime custom lists")
	}
	lists := &UserCustomLists{Anime: options.AnimeList.CustomLists, Manga: []string{}}
	if options.MangaList != nil {
		lists.Manga = normalizeCustomLists(options.MangaList.CustomLists)
	}
	return lists, nil
}

// CreateAnimeCustomList appends to the live settings because UpdateUser replaces the entire
// array. Keep existing names verbatim, including empty lists absent from the collection.
func CreateAnimeCustomList(client AnilistClient, logger *zerolog.Logger, token, name string) (*UserCustomLists, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil, errors.New("Enter a custom list name")
	}
	current, err := GetViewerCustomLists(client, logger, token)
	if err != nil {
		return nil, err
	}
	for _, existing := range current.Anime {
		if strings.EqualFold(strings.TrimSpace(existing), name) {
			return nil, errors.New("A custom list with that name already exists")
		}
	}
	saved, err := queryViewerLists(client, logger, token, createAnimeCustomListMutation, map[string]any{
		"lists": append(current.Anime, name),
	})
	if err != nil {
		return nil, err
	}
	for _, list := range saved.Anime {
		if list == name {
			return saved, nil
		}
	}
	return nil, errors.New("AniList did not confirm the new custom list")
}

// MergeCustomListNames combines viewer custom list names with any custom lists present in collection,
// preserving order and removing duplicates.
func MergeCustomListNames(viewerLists []string, collection *AnimeCollection) []string {
	merged := normalizeCustomLists(viewerLists)
	seen := make(map[string]struct{}, len(merged))
	for _, name := range merged {
		seen[name] = struct{}{}
	}

	if collection == nil || collection.MediaListCollection == nil {
		return merged
	}

	for _, list := range collection.MediaListCollection.Lists {
		if list == nil || list.IsCustomList == nil || !*list.IsCustomList || list.Name == nil {
			continue
		}
		name := strings.TrimSpace(*list.Name)
		if name == "" {
			continue
		}
		if _, ok := seen[name]; ok {
			continue
		}
		seen[name] = struct{}{}
		merged = append(merged, name)
	}

	return merged
}

// SaveMediaListEntryCustomLists updates the AniList custom list memberships for a media entry.
// When status is non-nil (for example PLANNING when adding an unlisted show), AniList creates or updates the entry status as well.
func SaveMediaListEntryCustomLists(client AnilistClient, mediaID int, customLists []string, status *MediaListStatus, logger *zerolog.Logger, token string) error {
	if client == nil {
		return errors.New("anilist client is nil")
	}

	reqBody, err := buildSaveCustomListsRequestBody(mediaID, customLists, status)
	if err != nil {
		return err
	}

	_, err = client.CustomQuery(reqBody, logger, token)
	return err
}
