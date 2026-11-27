package anilist

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/rs/zerolog"
	"github.com/stretchr/testify/require"
)

type animeOriginTestClient struct {
	AnilistClient
	request []byte
}

func (client *animeOriginTestClient) CustomQuery(body []byte, _ *zerolog.Logger, _ ...string) (interface{}, error) {
	client.request = body
	return ListAnime{}, nil
}

func TestListAnimeOriginFilters(t *testing.T) {
	tests := []struct {
		name     string
		country  *string
		excludes []string
		want     map[string]any
	}{
		{name: "all", want: map[string]any{}},
		{name: "donghua", country: new("CN"), want: map[string]any{"countryOfOrigin": "CN"}},
		{name: "exclude donghua", excludes: []string{"CN"}, want: map[string]any{"countryOfOrigin_not_in": []any{"CN"}}},
	}
	keys := make(map[string]string)
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			client := &animeOriginTestClient{}
			_, err := ListAnimeM(client, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil,
				tc.country, tc.excludes, nil, nil, "")
			require.NoError(t, err)
			var request struct {
				Query     string
				Variables map[string]any
			}
			require.NoError(t, json.Unmarshal(client.request, &request))
			require.Equal(t, tc.want, request.Variables)
			for variable := range tc.want {
				require.Contains(t, strings.ReplaceAll(request.Query, " ", ""), variable+":$"+variable)
			}
			key := ListAnimeCacheKey(nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, tc.country, tc.excludes)
			require.NotContains(t, keys, key)
			keys[key] = tc.name
		})
	}
}

func TestListAnimeStudioIntersection(t *testing.T) {
	client := &animeOriginTestClient{}
	search := func(ids []int) *ListAnime {
		list, err := ListAnimeM(client, new(2), new("Jujutsu Kaisen"), new(5), nil, nil, nil, nil,
			nil, nil, nil, nil, new(false), new("JP"), nil, ids, nil, "")
		require.NoError(t, err)
		return list
	}

	empty := search([]int{})
	require.Empty(t, empty.Page.Media)
	require.False(t, *empty.Page.PageInfo.HasNextPage)
	require.Empty(t, client.request, "a studio with no credits must not trigger an unrestricted search")

	search([]int{113415, 131573})
	var request struct {
		Query     string
		Variables map[string]any
	}
	require.NoError(t, json.Unmarshal(client.request, &request))
	require.Contains(t, strings.ReplaceAll(request.Query, " ", ""), "id_in:$ids")
	require.Equal(t, []any{float64(113415), float64(131573)}, request.Variables["ids"])
	require.Equal(t, "JP", request.Variables["countryOfOrigin"])
	require.Equal(t, "Jujutsu Kaisen", request.Variables["search"])
	require.Equal(t, float64(2), request.Variables["page"])
}
