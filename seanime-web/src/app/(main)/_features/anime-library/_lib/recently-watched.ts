import {
    AL_BaseAnime,
    Anime_EntryLibraryData,
    Anime_EntryListData,
    Anime_LibraryCollectionEntry,
    Anime_LibraryCollectionList,
    Anime_NakamaEntryLibraryData,
    Continuity_WatchHistory,
    Continuity_WatchHistoryItem,
} from "@/api/generated/types"

export type RecentlyWatchedFilter = "unfinished" | "all"

export type RecentlyWatchedEntry = {
    media: AL_BaseAnime
    mediaId: number
    listData?: Anime_EntryListData
    libraryData?: Anime_EntryLibraryData
    nakamaLibraryData?: Anime_NakamaEntryLibraryData
    lastWatchedAt: number
    lastWatchedEpisode: number
}

export function isRecentlyWatchedUnfinished(media: AL_BaseAnime, listData?: Anime_EntryListData): boolean {
    if (listData?.status === "COMPLETED" || listData?.status === "DROPPED") {
        return false
    }
    if (listData?.status === "REPEATING") {
        return true
    }
    if (media.status === "FINISHED" && (media.episodes ?? 0) > 0 && (listData?.progress ?? 0) >= media.episodes!) {
        return false
    }
    return true
}

function getWatchTimestamp(item?: Continuity_WatchHistoryItem): number {
    if (!item) return 0
    const parsed = Date.parse(item.timeUpdated || item.timeAdded || "")
    return Number.isFinite(parsed) ? parsed : 0
}

export function buildRecentlyWatchedEntries(params: {
    watchHistory: Continuity_WatchHistory | null | undefined
    libraryCollectionList: Anime_LibraryCollectionList[]
    allUserMedia?: AL_BaseAnime[]
    userAnimeListData?: Record<string, Anime_EntryListData>
    filter?: RecentlyWatchedFilter
    maxItems?: number
    enableAdultContent?: boolean
}): RecentlyWatchedEntry[] {
    const {
        watchHistory,
        libraryCollectionList,
        allUserMedia,
        userAnimeListData,
        filter = "unfinished",
        maxItems = 20,
        enableAdultContent = false,
    } = params

    if (!watchHistory) return []

    const libraryEntriesById = new Map<number, Anime_LibraryCollectionEntry>()
    for (const list of libraryCollectionList) {
        for (const entry of list?.entries ?? []) {
            if (entry?.mediaId) {
                libraryEntriesById.set(entry.mediaId, entry)
            }
        }
    }

    const userMediaById = new Map<number, AL_BaseAnime>()
    for (const media of allUserMedia ?? []) {
        if (media?.id) {
            userMediaById.set(media.id, media)
        }
    }

    const sortedItems = Object.values(watchHistory)
        .filter((item): item is Continuity_WatchHistoryItem => !!item && item.mediaId > 0)
        .sort((a, b) => {
            const diff = getWatchTimestamp(b) - getWatchTimestamp(a)
            if (diff !== 0) return diff
            return b.mediaId - a.mediaId
        })

    const limit = Math.max(1, Math.min(100, Math.floor(Number.isFinite(maxItems) ? maxItems : 20)))
    const results: RecentlyWatchedEntry[] = []

    for (const item of sortedItems) {
        const libEntry = libraryEntriesById.get(item.mediaId)
        const media = libEntry?.media ?? userMediaById.get(item.mediaId)
        if (!media) continue

        if (!enableAdultContent && media.isAdult) continue

        const listData = libEntry?.listData ?? userAnimeListData?.[String(item.mediaId)]

        if (filter === "unfinished" && !isRecentlyWatchedUnfinished(media, listData)) {
            continue
        }

        results.push({
            media,
            mediaId: item.mediaId,
            listData,
            libraryData: libEntry?.libraryData,
            nakamaLibraryData: libEntry?.nakamaLibraryData,
            lastWatchedAt: getWatchTimestamp(item),
            lastWatchedEpisode: item.episodeNumber,
        })

        if (results.length >= limit) break
    }

    return results
}
