package anilist

import (
	"sort"
	"strings"

	"github.com/rs/zerolog"
)

type BaseAnime_Relations struct {
	Edges []*BaseAnime_Relations_Edges `json:"edges,omitempty" graphql:"edges"`
}

type BaseAnime_Relations_Edges struct {
	RelationType *MediaRelation                  `json:"relationType,omitempty" graphql:"relationType"`
	Node         *BaseAnime_Relations_Edges_Node `json:"node,omitempty" graphql:"node"`
}

type BaseAnime_Relations_Edges_Node struct {
	ID        int                  `json:"id" graphql:"id"`
	Type      *MediaType           `json:"type,omitempty" graphql:"type"`
	Format    *MediaFormat         `json:"format,omitempty" graphql:"format"`
	StartDate *BaseAnime_StartDate `json:"startDate,omitempty" graphql:"startDate"`
}

// ListAnimeWithRelationsDocument extends ListAnimeDocument inside media(...) with lightweight
// relation edges so client search can distinguish S1 vs S2+ without mutating BaseAnime globally.
var ListAnimeWithRelationsDocument = strings.Replace(
	ListAnimeDocument,
	"... baseAnime",
	`... baseAnime
		relations {
			edges {
				relationType(version: 2)
				node {
					id
					type
					format
					startDate {
						year
						month
						day
					}
				}
			}
		}`,
	1,
)

func ListAnimeWithRelationsM(
	client AnilistClient,
	Page *int,
	Search *string,
	PerPage *int,
	Sort []*MediaSort,
	Status []*MediaStatus,
	Genres []*string,
	Tags []*string,
	AverageScoreGreater *int,
	Season *MediaSeason,
	SeasonYear *int,
	Format *MediaFormat,
	IsAdult *bool,
	CountryOfOrigin *string,
	CountryOfOriginNotIn []string,
	mediaIDs []int,
	logger *zerolog.Logger,
	token string,
	formats ...MediaFormat,
) (*ListAnime, error) {
	return listAnimeQuery(
		ListAnimeWithRelationsDocument,
		client,
		Page,
		Search,
		PerPage,
		Sort,
		Status,
		Genres,
		Tags,
		AverageScoreGreater,
		Season,
		SeasonYear,
		Format,
		IsAdult,
		CountryOfOrigin,
		CountryOfOriginNotIn,
		mediaIDs,
		logger,
		token,
		formats...,
	)
}

type WatchedFranchiseRelations struct {
	WatchedIDs        []int `json:"watchedIds"`
	WatchedRelatedIDs []int `json:"watchedRelatedIds"`
}

func isWatchedFranchiseStatus(status *MediaListStatus) bool {
	if status == nil {
		return false
	}
	return *status == MediaListStatusCompleted ||
		*status == MediaListStatusCurrent ||
		*status == MediaListStatusRepeating ||
		*status == MediaListStatusPaused
}

func isFranchiseRelationType(rel *MediaRelation) bool {
	if rel == nil {
		return false
	}
	return *rel == MediaRelationSequel ||
		*rel == MediaRelationPrequel ||
		*rel == MediaRelationParent ||
		*rel == MediaRelationSideStory
}

// ExtractWatchedFranchiseRelations collects watched/in-progress/paused anime IDs and their
// direct anime franchise relation IDs so Search's "S1 + Favorite" filter can match sequels.
func ExtractWatchedFranchiseRelations(collection *AnimeCollectionWithRelations) *WatchedFranchiseRelations {
	watchedSet := make(map[int]struct{})
	relatedSet := make(map[int]struct{})

	if collection != nil {
		for _, list := range collection.GetMediaListCollection().GetLists() {
			if list == nil || list.Entries == nil {
				continue
			}
			for _, entry := range list.Entries {
				if entry == nil || entry.Media == nil || entry.Media.ID <= 0 {
					continue
				}
				status := entry.Status
				if status == nil {
					status = list.Status
				}
				if !isWatchedFranchiseStatus(status) {
					continue
				}
				watchedSet[entry.Media.ID] = struct{}{}
				for _, edge := range entry.GetMedia().GetRelations().GetEdges() {
					if edge == nil || !isFranchiseRelationType(edge.RelationType) {
						continue
					}
					node := edge.GetNode()
					if node == nil || node.ID <= 0 || node.Type == nil || *node.Type != MediaTypeAnime {
						continue
					}
					if node.Format != nil && *node.Format == MediaFormatMusic {
						continue
					}
					relatedSet[node.ID] = struct{}{}
				}
			}
		}
	}

	watchedIDs := make([]int, 0, len(watchedSet))
	for id := range watchedSet {
		watchedIDs = append(watchedIDs, id)
	}
	sort.Ints(watchedIDs)

	watchedRelatedIDs := make([]int, 0, len(relatedSet))
	for id := range relatedSet {
		watchedRelatedIDs = append(watchedRelatedIDs, id)
	}
	sort.Ints(watchedRelatedIDs)

	return &WatchedFranchiseRelations{
		WatchedIDs:        watchedIDs,
		WatchedRelatedIDs: watchedRelatedIDs,
	}
}
