package goja_bindings

import "testing"

func TestIsAniListURL(t *testing.T) {
	tests := []struct {
		url  string
		want bool
	}{
		{"https://graphql.anilist.co", true},
		{"https://anilist.co/api", true},
		{"https://evil-anilist.co", false},
		{"https://example.com", false},
		{"not a url", false},
	}

	for _, tt := range tests {
		if got := isAniListURL(tt.url); got != tt.want {
			t.Errorf("isAniListURL(%q) = %v, want %v", tt.url, got, tt.want)
		}
	}
}
