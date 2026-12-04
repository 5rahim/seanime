package extension

import (
	"slices"
	"testing"
)

func TestGetNetworkAccessAllowedDomains(t *testing.T) {
	tests := []struct {
		name  string
		perms PluginPermissions
		want  []string
	}{
		{
			name:  "anilist scope allows anilist domains",
			perms: PluginPermissions{Scopes: []PluginPermissionScope{PluginPermissionAnilist}},
			want:  []string{"graphql.anilist.co", "anilist.co"},
		},
		{
			name:  "anilist token scope allows anilist domains",
			perms: PluginPermissions{Scopes: []PluginPermissionScope{PluginPermissionAnilistToken}},
			want:  []string{"graphql.anilist.co", "anilist.co"},
		},
		{
			name: "network access is kept",
			perms: PluginPermissions{
				Scopes: []PluginPermissionScope{PluginPermissionAnilist},
				Allow:  PluginAllowlist{NetworkAccess: PluginNetworkAcess{AllowedDomains: []string{"example.com"}}},
			},
			want: []string{"example.com", "graphql.anilist.co", "anilist.co"},
		},
		{
			name:  "no anilist scope and no network access denies all",
			perms: PluginPermissions{Scopes: []PluginPermissionScope{PluginPermissionDatabase}},
			want:  []string{},
		},
		{
			name: "wildcard without reasoning is ignored but anilist is still allowed",
			perms: PluginPermissions{
				Scopes: []PluginPermissionScope{PluginPermissionAnilist},
				Allow:  PluginAllowlist{NetworkAccess: PluginNetworkAcess{AllowedDomains: []string{"*"}}},
			},
			want: []string{"graphql.anilist.co", "anilist.co"},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := tt.perms.GetNetworkAccessAllowedDomains()
			if !slices.Equal(got, tt.want) {
				t.Fatalf("got %v, want %v", got, tt.want)
			}
		})
	}

	var nilPerms *PluginPermissions
	if got := nilPerms.GetNetworkAccessAllowedDomains(); len(got) != 0 {
		t.Fatalf("nil permissions returned %v, want empty", got)
	}
}
