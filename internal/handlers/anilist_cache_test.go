package handlers

import (
	"seanime/internal/api/anilist"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRecentAiringAnimeCacheKey(t *testing.T) {
	p1, pp1 := 1, 50
	p2, pp2 := 1, 50
	g1, l1, ny1 := 1000, 2000, true
	g2, l2, ny2 := 1000, 2000, true
	s1 := anilist.AiringSortTime
	s2 := anilist.AiringSortTime
	q1, q2 := "frieren", "frieren"

	k1 := recentAiringAnimeCacheKey(&p1, &q1, &pp1, &g1, &l1, &ny1, []*anilist.AiringSort{&s1})
	k2 := recentAiringAnimeCacheKey(&p2, &q2, &pp2, &g2, &l2, &ny2, []*anilist.AiringSort{&s2})
	require.Equal(t, k1, k2)

	p3 := 2
	k3 := recentAiringAnimeCacheKey(&p3, &q2, &pp2, &g2, &l2, &ny2, []*anilist.AiringSort{&s2})
	require.NotEqual(t, k1, k3)
}
