package anilist

import (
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
