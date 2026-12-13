package anilist

import "testing"

func TestStudioDirectoryCredits(t *testing.T) {
	node := func(id int, status string, y, m, d int) *studioCredit {
		n := &studioCredit{ID: id, Type: "ANIME", Status: status}
		n.StartDate.Year, n.StartDate.Month, n.StartDate.Day = y, m, d
		return n
	}
	first := node(1, "FINISHED", 2025, 3, 1)
	s := directoryEntry{next: 1, seen: map[int]bool{}}
	err := s.consume(&studioCreditPage{&studioPageInfo{true}, []*studioCredit{first, first, node(2, "NOT_YET_RELEASED", 2026, 1, 1)}}, "2026-12-03")
	if err != nil || s.next != 2 {
		t.Fatalf("first page: %v, next %d", err, s.next)
	}
	manga := node(8, "FINISHED", 2026, 12, 3)
	manga.Type = "MANGA"
	err = s.consume(&studioCreditPage{&studioPageInfo{false}, []*studioCredit{
		first, node(3, "RELEASING", 2026, 12, 4), node(4, "CANCELLED", 2026, 12, 3),
		node(5, "RELEASING", 2026, 11, 0), node(6, "FINISHED", 0, 0, 0), manga,
	}}, "2026-12-03")
	if err != nil || s.next != 0 || s.AnimeCount != 6 || s.Recent != "2026-11" {
		t.Fatalf("completed studio: %+v, %v", s, err)
	}
	if err := s.consume(&studioCreditPage{PageInfo: &studioPageInfo{true}}, "2026-12-03"); err == nil {
		t.Fatal("accepted incomplete page")
	}
}

func TestStudioDirectoryFiltersUseDistinctCredits(t *testing.T) {
	entry := directoryEntry{next: 1, seen: map[int]bool{}}
	chinese := &studioCredit{ID: 1, Type: "ANIME", CountryOfOrigin: "CN"}
	adult := &studioCredit{ID: 2, Type: "ANIME", CountryOfOrigin: "JP", IsAdult: true}
	if err := entry.consume(&studioCreditPage{&studioPageInfo{true}, []*studioCredit{chinese, chinese, adult}}, "2026-12-06"); err != nil {
		t.Fatal(err)
	}
	anotherChinese := &studioCredit{ID: 3, Type: "ANIME", CountryOfOrigin: "CN", IsAdult: true}
	unknown := &studioCredit{ID: 4, Type: "ANIME"}
	if err := entry.consume(&studioCreditPage{&studioPageInfo{false}, []*studioCredit{chinese, anotherChinese, unknown}}, "2026-12-06"); err != nil {
		t.Fatal(err)
	}
	if entry.AnimeCount != 4 || !entry.MostlyChinese || entry.MostlyAdult {
		t.Fatalf("wrong classification: %+v", entry.DirectoryStudio)
	}
}
