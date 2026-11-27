package anilist

import (
	"context"
	"fmt"
	"seanime/internal/util/result"
	"strings"
	"time"

	"github.com/goccy/go-json"
	"github.com/rs/zerolog"
)

func QueryStudio[T any](client AnilistClient, query string, variables map[string]any, logger *zerolog.Logger, token string) (*T, error) {
	body, err := json.Marshal(map[string]any{"query": query, "variables": variables})
	if err != nil {
		return nil, err
	}
	data, err := client.CustomQuery(body, logger, token)
	if err != nil {
		return nil, err
	}
	encoded, err := json.Marshal(data)
	if err != nil {
		return nil, err
	}
	var result T
	if err := json.Unmarshal(encoded, &result); err != nil {
		return nil, err
	}
	return &result, nil
}

type studioCreditsKey struct {
	id       int
	mainOnly bool
	token    string
}

var studioCredits = result.NewBoundedCache[studioCreditsKey, []int](128)

// Studio.media supplies the credits, while Page.media applies Search's filters and sorting.
// Fetch only IDs here so searches against the same studio can reuse its credit list.
func StudioMediaIDs(ctx context.Context, client AnilistClient, id int, mainOnly bool, logger *zerolog.Logger, token string) ([]int, error) {
	key := studioCreditsKey{id, mainOnly, token}
	if ids, ok := studioCredits.Get(key); ok {
		return ids, nil
	}
	variables := map[string]any{"id": id}
	if mainOnly {
		variables["main"] = true
	}
	type creditPage struct {
		PageInfo *struct{ HasNextPage bool }
		Nodes    []*struct{ ID int }
	}
	ids := make([]int, 0)
	const batchSize = 4
	for first := 1; ; first += batchSize {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		var fields strings.Builder
		for i := range batchSize {
			fmt.Fprintf(&fields, "p%d: media(page:%d,perPage:50,sort:ID,isMain:$main){pageInfo{hasNextPage} nodes{id}}\n", i, first+i)
		}
		query := "query StudioCreditIds($id:Int!, $main:Boolean){Studio(id:$id){" + fields.String() + "}}"
		batch, err := QueryStudio[struct{ Studio map[string]*creditPage }](client, query, variables, logger, token)
		if err != nil {
			return nil, err
		}
		for i := range batchSize {
			page := batch.Studio[fmt.Sprintf("p%d", i)]
			if page == nil || page.PageInfo == nil || (page.PageInfo.HasNextPage && len(page.Nodes) == 0) {
				return nil, fmt.Errorf("missing studio credits on page %d", first+i)
			}
			for _, node := range page.Nodes {
				if node != nil {
					ids = append(ids, node.ID)
				}
			}
			if !page.PageInfo.HasNextPage {
				studioCredits.SetT(key, ids, 10*time.Minute)
				return ids, nil
			}
		}
	}
}
