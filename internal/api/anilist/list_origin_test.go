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
				tc.country, tc.excludes, nil, "")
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
