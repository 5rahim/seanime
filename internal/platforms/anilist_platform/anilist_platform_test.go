package anilist_platform

import (
	"context"
	"encoding/json"
	"sync"
	"testing"

	"seanime/internal/api/anilist"
	"seanime/internal/hook"
	"seanime/internal/hook_resolver"
	"seanime/internal/platforms/platform"
	"seanime/internal/platforms/shared_platform"
	"seanime/internal/util"

	"github.com/gqlgo/gqlgenc/clientv2"
	"github.com/samber/mo"
	"github.com/stretchr/testify/require"
)

type collectionClient struct {
	anilist.AnilistClient
}

func (collectionClient) AnimeCollection(context.Context, *string, ...clientv2.RequestInterceptor) (*anilist.AnimeCollection, error) {
	return newTestCollection(), nil
}

func newTestCollection() *anilist.AnimeCollection {
	entries := make([]*anilist.AnimeListEntry, 0, 50)
	for id := range 50 {
		entries = append(entries, &anilist.AnimeListEntry{
			ID:      id + 1,
			Private: new(false),
			Media:   &anilist.BaseAnime{ID: id + 1, IsAdult: new(false)},
		})
	}
	return &anilist.AnimeCollection{MediaListCollection: &anilist.AnimeCollection_MediaListCollection{
		Lists: []*anilist.AnimeList{{Status: new(anilist.MediaListStatusCurrent), Entries: entries}},
	}}
}

func newTestPlatform(t *testing.T) (*AnilistPlatform, hook.Manager) {
	t.Helper()

	logger := util.NewLogger()
	oldManager := hook.GlobalHookManager
	manager := hook.NewHookManager(hook.NewHookManagerOptions{Logger: logger})
	hook.SetGlobalHookManager(manager)
	t.Cleanup(func() { hook.SetGlobalHookManager(oldManager) })

	return &AnilistPlatform{
		logger:        logger,
		username:      mo.Some("user"),
		anilistClient: collectionClient{},
		helper:        &shared_platform.PlatformHelper{},
	}, manager
}

func TestCachedCollectionHooksDoNotEditSharedCollection(t *testing.T) {
	ap, manager := newTestPlatform(t)
	_, err := ap.GetAnimeCollection(t.Context(), true)
	require.NoError(t, err)

	edit := func(ac *anilist.AnimeCollection) {
		list := ac.MediaListCollection.Lists[0]
		clear(list.Entries)
		list.Entries = list.Entries[:0]
	}
	manager.OnGetCachedAnimeCollection().BindFunc(func(e hook_resolver.Resolver) error {
		edit(e.(*platform.GetCachedAnimeCollectionEvent).AnimeCollection)
		return e.Next()
	})
	manager.OnGetCachedRawAnimeCollection().BindFunc(func(e hook_resolver.Resolver) error {
		edit(e.(*platform.GetCachedRawAnimeCollectionEvent).AnimeCollection)
		return e.Next()
	})

	shared := ap.animeCollection.MustGet()
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			for range 20 {
				ret, err := ap.GetAnimeCollection(context.Background(), false)
				if err != nil || len(ret.MediaListCollection.Lists[0].Entries) != 0 {
					t.Error("expected the edited collection")
				}
				if _, err := ap.GetRawAnimeCollection(context.Background(), false); err != nil {
					t.Error(err)
				}
			}
		})
		wg.Go(func() {
			for range 20 {
				if _, found := shared.GetListEntryFromAnimeId(50); !found {
					t.Error("expected the shared collection to be unchanged")
				}
				if _, err := json.Marshal(shared); err != nil {
					t.Error(err)
				}
			}
		})
	}
	wg.Wait()
}

func TestRefreshCollectionHookEditsAreKept(t *testing.T) {
	ap, manager := newTestPlatform(t)
	manager.OnGetAnimeCollection().BindFunc(func(e hook_resolver.Resolver) error {
		list := e.(*platform.GetAnimeCollectionEvent).AnimeCollection.MediaListCollection.Lists[0]
		list.Entries = list.Entries[:1]
		return e.Next()
	})

	ret, err := ap.RefreshAnimeCollection(t.Context())
	require.NoError(t, err)
	require.Len(t, ret.MediaListCollection.Lists[0].Entries, 1)

	cached, err := ap.GetAnimeCollection(t.Context(), false)
	require.NoError(t, err)
	require.Len(t, cached.MediaListCollection.Lists[0].Entries, 1)
}
