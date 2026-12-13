package anilist

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/rs/zerolog"
	"github.com/stretchr/testify/require"
)

func TestListAnimeWithRelationsDocumentAndQuery(t *testing.T) {
	// Ensure relations were injected into media(...) and not inside fragment baseAnime
	fragIdx := strings.Index(ListAnimeWithRelationsDocument, "fragment baseAnime on Media")
	relIdx := strings.Index(ListAnimeWithRelationsDocument, "relations {")
	require.Greater(t, fragIdx, 0)
	require.Greater(t, relIdx, 0)
	require.Less(t, relIdx, fragIdx, "relations must live in ListAnime media(...) rather than fragment baseAnime")
	require.Contains(t, ListAnimeWithRelationsDocument, "... baseAnime")

	client := &animeOriginTestClient{}
	_, err := ListAnimeWithRelationsM(
		client,
		new(1),
		new("Frieren"),
		new(48),
		nil,
		nil,
		nil,
		nil,
		nil,
		nil,
		nil,
		nil,
		new(false),
		nil,
		[]string{"CN"},
		nil,
		nil,
		"",
		MediaFormatTv,
	)
	require.NoError(t, err)

	var request struct {
		Query     string
		Variables map[string]any
	}
	require.NoError(t, json.Unmarshal(client.request, &request))
	require.Contains(t, request.Query, "relations {")
	require.Contains(t, request.Query, "relationType(version: 2)")
	require.Equal(t, "Frieren", request.Variables["search"])
	require.Equal(t, []any{"CN"}, request.Variables["countryOfOrigin_not_in"])
	require.Equal(t, []any{"TV"}, request.Variables["formats"])
}

func TestExtractWatchedFranchiseRelations(t *testing.T) {
	completed := MediaListStatusCompleted
	current := MediaListStatusCurrent
	repeating := MediaListStatusRepeating
	paused := MediaListStatusPaused
	dropped := MediaListStatusDropped
	planning := MediaListStatusPlanning

	animeType := MediaTypeAnime
	mangaType := MediaTypeManga
	tvFormat := MediaFormatTv
	musicFormat := MediaFormatMusic

	sequel := MediaRelationSequel
	prequel := MediaRelationPrequel
	parent := MediaRelationParent
	sideStory := MediaRelationSideStory
	adaptation := MediaRelationAdaptation

	col := &AnimeCollectionWithRelations{
		MediaListCollection: &AnimeCollectionWithRelations_MediaListCollection{
			Lists: []*AnimeCollectionWithRelations_MediaListCollection_Lists{
				{
					Status: &completed,
					Entries: []*AnimeCollectionWithRelations_MediaListCollection_Lists_Entries{
						{
							Status: &completed,
							Media: &CompleteAnime{
								ID: 100,
								Relations: &CompleteAnime_Relations{
									Edges: []*CompleteAnime_Relations_Edges{
										{RelationType: &sequel, Node: &BaseAnime{ID: 101, Type: &animeType, Format: &tvFormat}},
										{RelationType: &adaptation, Node: &BaseAnime{ID: 901, Type: &mangaType}},
										{RelationType: &sideStory, Node: &BaseAnime{ID: 902, Type: &animeType, Format: &musicFormat}},
									},
								},
							},
						},
					},
				},
				{
					Status: &current,
					Entries: []*AnimeCollectionWithRelations_MediaListCollection_Lists_Entries{
						{
							Status: &repeating,
							Media: &CompleteAnime{
								ID: 200,
								Relations: &CompleteAnime_Relations{
									Edges: []*CompleteAnime_Relations_Edges{
										{RelationType: &prequel, Node: &BaseAnime{ID: 199, Type: &animeType, Format: &tvFormat}},
										{RelationType: &parent, Node: &BaseAnime{ID: 198, Type: &animeType, Format: &tvFormat}},
									},
								},
							},
						},
						{
							Status: &paused,
							Media: &CompleteAnime{
								ID: 300,
								Relations: &CompleteAnime_Relations{
									Edges: []*CompleteAnime_Relations_Edges{
										{RelationType: &sideStory, Node: &BaseAnime{ID: 301, Type: &animeType, Format: &tvFormat}},
									},
								},
							},
						},
					},
				},
				{
					Status: &dropped,
					Entries: []*AnimeCollectionWithRelations_MediaListCollection_Lists_Entries{
						{
							Status: &dropped,
							Media: &CompleteAnime{
								ID: 400,
								Relations: &CompleteAnime_Relations{
									Edges: []*CompleteAnime_Relations_Edges{
										{RelationType: &sequel, Node: &BaseAnime{ID: 401, Type: &animeType, Format: &tvFormat}},
									},
								},
							},
						},
					},
				},
				{
					Status: &planning,
					Entries: []*AnimeCollectionWithRelations_MediaListCollection_Lists_Entries{
						{
							Status: &planning,
							Media: &CompleteAnime{
								ID: 500,
								Relations: &CompleteAnime_Relations{
									Edges: []*CompleteAnime_Relations_Edges{
										{RelationType: &sequel, Node: &BaseAnime{ID: 501, Type: &animeType, Format: &tvFormat}},
									},
								},
							},
						},
					},
				},
			},
		},
	}

	got := ExtractWatchedFranchiseRelations(col)
	require.Equal(t, []int{100, 200, 300}, got.WatchedIDs)
	require.Equal(t, []int{101, 198, 199, 301}, got.WatchedRelatedIDs)

	var nilCol *AnimeCollectionWithRelations
	empty := ExtractWatchedFranchiseRelations(nilCol)
	require.Empty(t, empty.WatchedIDs)
	require.Empty(t, empty.WatchedRelatedIDs)
}

func init() {
	_ = zerolog.Nop()
}
