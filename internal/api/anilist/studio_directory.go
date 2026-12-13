package anilist

import (
	"fmt"
	"strings"
	"time"

	"github.com/rs/zerolog"
)

type StudioTitle struct {
	ID     int    `json:"id"`
	Title  string `json:"title"`
	weight int
}

type DirectoryStudio struct {
	MostlyChinese     bool          `json:"mostlyChinese"`
	MostlyAdult       bool          `json:"mostlyAdult"`
	Popular           []StudioTitle `json:"popular,omitempty"`
	TopScored         []StudioTitle `json:"topScored,omitempty"`
	ID                int           `json:"id"`
	Name              string        `json:"name"`
	IsAnimationStudio bool          `json:"isAnimationStudio"`
	Favourites        int           `json:"favourites"`
	AnimeCount        int           `json:"animeCount"`
	Recent            string        `json:"recent"`
}

type studioPageInfo struct{ HasNextPage bool }
type studioCredit struct {
	ID                       int
	Type, Status             string
	IsAdult                  bool
	CountryOfOrigin          string
	Popularity, AverageScore int
	Title                    struct{ Romaji, English string }
	StartDate                struct{ Year, Month, Day int }
}
type studioCreditPage struct {
	PageInfo *studioPageInfo
	Nodes    []*studioCredit
}

func (n studioCredit) premiere(today string) string {
	if n.Status != "FINISHED" && n.Status != "RELEASING" && n.Status != "HIATUS" {
		return ""
	}
	d := n.StartDate
	if d.Year < 1 {
		return ""
	}
	date := fmt.Sprintf("%04d", d.Year)
	if d.Month > 0 {
		date += fmt.Sprintf("-%02d", d.Month)
		if d.Day > 0 {
			date += fmt.Sprintf("-%02d", d.Day)
		}
	}
	if date > today {
		return ""
	}
	return date
}

type directoryEntry struct {
	DirectoryStudio
	Media            *studioCreditPage
	seen             map[int]bool
	next             int
	knownOriginCount int
	chineseCount     int
	adultCount       int
}

// Each studio retains only its three highest-ranked distinct public titles per list.
func rankedTitle(list []StudioTitle, candidate StudioTitle) []StudioTitle {
	if candidate.weight <= 0 || candidate.Title == "" {
		return list
	}
	pos := 0
	for pos < len(list) && (list[pos].weight > candidate.weight || (list[pos].weight == candidate.weight && list[pos].ID < candidate.ID)) {
		pos++
	}
	if pos >= 3 {
		return list
	}
	list = append(list, StudioTitle{})
	copy(list[pos+1:], list[pos:])
	list[pos] = candidate
	return list[:min(3, len(list))]
}

func (s *directoryEntry) consume(p *studioCreditPage, today string) error {
	if p == nil || p.PageInfo == nil || p.Nodes == nil || (p.PageInfo.HasNextPage && len(p.Nodes) == 0) {
		return fmt.Errorf("incomplete AniList credits for studio %d on page %d", s.ID, s.next)
	}
	for _, n := range p.Nodes {
		if n == nil || n.Type != "ANIME" || s.seen[n.ID] {
			continue
		}
		s.seen[n.ID] = true
		s.AnimeCount++
		if n.CountryOfOrigin != "" {
			s.knownOriginCount++
		}
		if n.CountryOfOrigin == "CN" {
			s.chineseCount++
		}
		if n.IsAdult {
			s.adultCount++
		}
		if !n.IsAdult {
			title := n.Title.Romaji
			if title == "" {
				title = n.Title.English
			}
			s.Popular = rankedTitle(s.Popular, StudioTitle{n.ID, title, n.Popularity})
			s.TopScored = rankedTitle(s.TopScored, StudioTitle{n.ID, title, n.AverageScore})
		}
		if date := n.premiere(today); date > s.Recent {
			s.Recent = date
		}
	}
	if p.PageInfo.HasNextPage {
		s.next++
	} else {
		s.next = 0
		s.seen = nil
		s.MostlyChinese = s.chineseCount > s.knownOriginCount/2
		s.MostlyAdult = s.adultCount > s.AnimeCount/2
	}
	return nil
}

const directoryCreditFields = `{ pageInfo { hasNextPage } nodes { id type status isAdult countryOfOrigin popularity averageScore title { romaji english } startDate { year month day } } }`

// PageInfo.total is approximate. Follow both connections to exhaustion, including
// non-main credits. Keep only aggregate values once a studio is complete.
func BuildStudioDirectory(client AnilistClient, logger *zerolog.Logger, progress func(int)) ([]DirectoryStudio, error) {
	today := time.Now().Format("2006-01-02")
	rows := make([]*directoryEntry, 0)
	pending := make([]*directoryEntry, 0)
	seen := make(map[int]bool)
	const directoryQuery = `query($page:Int!){Page(page:$page,perPage:50){pageInfo{hasNextPage} studios(sort:ID){id name isAnimationStudio favourites media(page:1,perPage:25,sort:ID)` + directoryCreditFields + `}}}`
	for page := 1; ; page++ {
		data, err := QueryStudio[struct {
			Page *struct {
				PageInfo *studioPageInfo
				Studios  []*directoryEntry
			}
		}](client, directoryQuery, map[string]any{"page": page}, logger, "")
		if err != nil {
			return nil, err
		}
		if data.Page == nil || data.Page.PageInfo == nil || data.Page.Studios == nil || (data.Page.PageInfo.HasNextPage && len(data.Page.Studios) == 0) {
			return nil, fmt.Errorf("incomplete AniList studio page %d", page)
		}
		for _, s := range data.Page.Studios {
			if s == nil || seen[s.ID] {
				continue
			}
			seen[s.ID] = true
			s.next = 1
			s.seen = make(map[int]bool)
			if err := s.consume(s.Media, today); err != nil {
				return nil, err
			}
			s.Media = nil
			rows = append(rows, s)
			if s.next != 0 {
				pending = append(pending, s)
			}
		}
		progress(len(rows) - len(pending))
		if !data.Page.PageInfo.HasNextPage {
			break
		}
	}
	for len(pending) > 0 {
		// One Page.studios query per batch leaves more of AniList's request
		// budget available than a separate root Studio query per ID.
		const pagesPerBatch = 4
		start := pending[0].next
		size := 1
		for size < min(20, len(pending)) && pending[size].next == start {
			size++
		}
		batch := pending[:size]
		pending = pending[size:]
		var query strings.Builder
		query.WriteString("query($ids:[Int]){Page(page:1,perPage:50){studios(id_in:$ids,sort:ID){id ")
		for i := 0; i < pagesPerBatch; i++ {
			fmt.Fprintf(&query, "p%d:media(page:%d,perPage:25,sort:ID)%s ", i, start+i, directoryCreditFields)
		}
		query.WriteString("}}}")
		ids := make([]int, 0, size)
		for _, s := range batch {
			ids = append(ids, s.ID)
		}
		type creditBatch struct {
			ID             int
			P0, P1, P2, P3 *studioCreditPage
		}
		data, err := QueryStudio[struct {
			Page *struct{ Studios []creditBatch }
		}](client, query.String(), map[string]any{"ids": ids}, logger, "")
		if err != nil {
			return nil, err
		}
		if data.Page == nil || len(data.Page.Studios) != size {
			return nil, fmt.Errorf("incomplete AniList studio credit batch")
		}
		byID := make(map[int]creditBatch, size)
		for _, studio := range data.Page.Studios {
			byID[studio.ID] = studio
		}
		for _, s := range batch {
			credit := byID[s.ID]
			for _, page := range []*studioCreditPage{credit.P0, credit.P1, credit.P2, credit.P3} {
				if err := s.consume(page, today); err != nil {
					return nil, err
				}
				if s.next == 0 {
					break
				}
			}
			if s.next != 0 {
				pending = append(pending, s)
			}
		}
		progress(len(rows) - len(pending))
	}
	result := make([]DirectoryStudio, len(rows))
	for i, s := range rows {
		result[i] = s.DirectoryStudio
	}
	return result, nil
}
