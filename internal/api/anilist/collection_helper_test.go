package anilist

import "testing"

func TestAnimeCollectionMissingMedia(t *testing.T) {
	valid := &AnimeListEntry{Media: &BaseAnime{ID: 42}}
	list := &AnimeList{Entries: []*AnimeListEntry{nil, {}, valid}}
	collection := &AnimeCollection{
		MediaListCollection: &AnimeCollection_MediaListCollection{
			Lists: []*AnimeList{nil, list},
		},
	}

	if entry, ok := collection.GetListEntryFromAnimeId(42); !ok || entry != valid {
		t.Fatalf("lookup returned %v, %v, want the valid entry", entry, ok)
	}
	if _, ok := collection.GetListEntryFromAnimeId(99); ok {
		t.Fatal("lookup unexpectedly found an unknown anime")
	}
	if anime := collection.GetAllAnime(); len(anime) != 1 || anime[0] != valid.Media {
		t.Fatalf("GetAllAnime returned %v, want only the valid media", anime)
	}

	cleaned := collection.WithoutMissingMedia()
	lists := cleaned.MediaListCollection.Lists
	if len(lists) != 1 || len(lists[0].Entries) != 1 || lists[0].Entries[0] != valid {
		t.Fatalf("cleaned collection contains unexpected lists: %v", lists)
	}
	if len(collection.MediaListCollection.Lists) != 2 || len(list.Entries) != 3 {
		t.Fatal("filtering mutated the original collection")
	}
}
