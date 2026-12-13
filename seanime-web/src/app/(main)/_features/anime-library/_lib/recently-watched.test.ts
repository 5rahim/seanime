import { AL_BaseAnime, Anime_EntryListData, Anime_LibraryCollectionList, Continuity_WatchHistory } from "@/api/generated/types"
import { describe, expect, it } from "vitest"
import { buildRecentlyWatchedEntries, isRecentlyWatchedUnfinished } from "./recently-watched"

function makeAnime(id: number, overrides: Partial<AL_BaseAnime> = {}): AL_BaseAnime {
    return {
        id,
        isAdult: false,
        status: "FINISHED",
        episodes: 12,
        title: { userPreferred: `Anime ${id}` },
        ...overrides,
    } as AL_BaseAnime
}

function makeHistoryItem(mediaId: number, timeUpdated: string, episodeNumber = 1) {
    return {
        kind: "mediastream" as const,
        filepath: "",
        mediaId,
        episodeNumber,
        currentTime: 120,
        duration: 1400,
        timeAdded: timeUpdated,
        timeUpdated,
    }
}

describe("isRecentlyWatchedUnfinished", () => {
    it("excludes COMPLETED and DROPPED entries", () => {
        expect(isRecentlyWatchedUnfinished(makeAnime(1), { status: "COMPLETED", progress: 12 } as Anime_EntryListData)).toBe(false)
        expect(isRecentlyWatchedUnfinished(makeAnime(2), { status: "DROPPED", progress: 4 } as Anime_EntryListData)).toBe(false)
    })

    it("keeps REPEATING entries even when progress meets episodes", () => {
        expect(isRecentlyWatchedUnfinished(makeAnime(3, { episodes: 12 }), { status: "REPEATING", progress: 12 } as Anime_EntryListData)).toBe(true)
    })

    it("excludes FINISHED shows whose progress reached total episodes", () => {
        expect(isRecentlyWatchedUnfinished(makeAnime(4, { status: "FINISHED", episodes: 12 }), { status: "CURRENT", progress: 12 } as Anime_EntryListData)).toBe(false)
        expect(isRecentlyWatchedUnfinished(makeAnime(5, { status: "FINISHED", episodes: 12 }), { status: "PAUSED", progress: 11 } as Anime_EntryListData)).toBe(true)
    })

    it("keeps CURRENT, PAUSED, PLANNING, and untracked entries", () => {
        expect(isRecentlyWatchedUnfinished(makeAnime(6, { status: "RELEASING", episodes: 12 }), { status: "CURRENT", progress: 12 } as Anime_EntryListData)).toBe(true)
        expect(isRecentlyWatchedUnfinished(makeAnime(7), { status: "PAUSED", progress: 3 } as Anime_EntryListData)).toBe(true)
        expect(isRecentlyWatchedUnfinished(makeAnime(8), { status: "PLANNING", progress: 0 } as Anime_EntryListData)).toBe(true)
        expect(isRecentlyWatchedUnfinished(makeAnime(9))).toBe(true)
    })
})

describe("buildRecentlyWatchedEntries", () => {
    const watchHistory: Continuity_WatchHistory = {
        1: makeHistoryItem(1, "2026-12-08T10:00:00Z", 5),
        2: makeHistoryItem(2, "2026-12-09T12:00:00Z", 12),
        3: makeHistoryItem(3, "2026-12-09T11:00:00Z", 2),
        4: makeHistoryItem(4, "2026-12-09T13:00:00Z", 1),
        5: makeHistoryItem(5, "2026-12-07T09:00:00Z", 4),
    }

    const libraryCollectionList: Anime_LibraryCollectionList[] = [
        {
            type: "CURRENT",
            status: "CURRENT",
            entries: [
                {
                    mediaId: 1,
                    media: makeAnime(1),
                    listData: { status: "CURRENT", progress: 5 } as Anime_EntryListData,
                    libraryData: { allFilesLocked: false, sharedPath: "/a", unwatchedCount: 7, mainFileCount: 12 },
                },
            ],
        },
        {
            type: "COMPLETED",
            status: "COMPLETED",
            entries: [
                {
                    mediaId: 2,
                    media: makeAnime(2),
                    listData: { status: "COMPLETED", progress: 12 } as Anime_EntryListData,
                },
            ],
        },
    ]

    const allUserMedia: AL_BaseAnime[] = [
        makeAnime(1),
        makeAnime(2),
        makeAnime(3),
        makeAnime(4, { isAdult: true }),
        makeAnime(5),
    ]

    const userAnimeListData: Record<string, Anime_EntryListData> = {
        "3": { status: "PAUSED", progress: 2 } as Anime_EntryListData,
        "4": { status: "CURRENT", progress: 1 } as Anime_EntryListData,
        "5": { status: "DROPPED", progress: 4 } as Anime_EntryListData,
    }

    it("sorts newest-first, filters unfinished by default, and resolves both library and AniList fallback media", () => {
        const res = buildRecentlyWatchedEntries({
            watchHistory,
            libraryCollectionList,
            allUserMedia,
            userAnimeListData,
            filter: "unfinished",
        })

        expect(res.map(r => r.mediaId)).toEqual([3, 1])
        expect(res[0].listData?.status).toBe("PAUSED")
        expect(res[1].libraryData?.sharedPath).toBe("/a")
    })

    it("includes completed and dropped entries when filter is 'all'", () => {
        const res = buildRecentlyWatchedEntries({
            watchHistory,
            libraryCollectionList,
            allUserMedia,
            userAnimeListData,
            filter: "all",
        })

        expect(res.map(r => r.mediaId)).toEqual([2, 3, 1, 5])
    })

    it("respects enableAdultContent and clamps maxItems", () => {
        const withAdult = buildRecentlyWatchedEntries({
            watchHistory,
            libraryCollectionList,
            allUserMedia,
            userAnimeListData,
            filter: "all",
            enableAdultContent: true,
            maxItems: 2,
        })
        expect(withAdult.map(r => r.mediaId)).toEqual([4, 2])

        const clampedZero = buildRecentlyWatchedEntries({
            watchHistory,
            libraryCollectionList,
            allUserMedia,
            userAnimeListData,
            filter: "all",
            maxItems: 0,
        })
        expect(clampedZero.length).toBe(1)
    })
})
