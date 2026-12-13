export type SeriesSeasonFilter = "all" | "s1" | "s2plus" | "s1_favorite"

export const ADVANCED_SEARCH_SERIES_SEASON: { value: SeriesSeasonFilter; label: string }[] = [
    { value: "all", label: "All seasons (S1 & S2+)" },
    { value: "s1", label: "S1 only" },
    { value: "s2plus", label: "S2+ only" },
    { value: "s1_favorite", label: "S1 + Favorite" },
]

export type FuzzyDate = {
    year?: number | null
    month?: number | null
    day?: number | null
}

export type RelationEdgeLike = {
    relationType?: string | null
    node?: {
        id: number
        type?: string | null
        format?: string | null
        startDate?: FuzzyDate | null
    } | null
}

export type MediaWithRelations = {
    id: number
    startDate?: FuzzyDate | null
    relations?: {
        edges?: Array<RelationEdgeLike | null | undefined> | null
    } | null
}

const WATCHED_OR_COMPLETED_STATUSES = new Set(["COMPLETED", "REPEATING", "CURRENT", "PAUSED", "DROPPED"])
const FAVORITE_FRANCHISE_STATUSES = new Set(["COMPLETED", "REPEATING", "CURRENT", "PAUSED"])
const FRANCHISE_EDGE_TYPES = new Set(["PREQUEL", "PARENT", "SIDE_STORY", "SEQUEL"])

/** Returns true if both dates have a year and `a` is strictly later than `b` at shared precision. */
export function isDateStrictlyAfter(a?: FuzzyDate | null, b?: FuzzyDate | null): boolean {
    if (!a?.year || !b?.year) return false
    if (a.year !== b.year) return a.year > b.year
    if (a.month && b.month && a.month !== b.month) return a.month > b.month
    if (a.month && b.month && a.day && b.day && a.day !== b.day) return a.day > b.day
    return false
}

/**
 * Returns true if the anime has an earlier anime prequel (ignoring music videos,
 * specials, and retroactive chronological prequels released after this entry).
 */
export function hasPriorAnimePrequel(media: MediaWithRelations): boolean {
    const edges = media.relations?.edges
    if (!edges?.length) return false

    for (const edge of edges) {
        if (!edge || edge.relationType !== "PREQUEL") continue
        const node = edge.node
        if (!node || node.type !== "ANIME") continue
        if (node.format === "MUSIC" || node.format === "SPECIAL") continue
        if (isDateStrictlyAfter(node.startDate, media.startDate)) continue
        return true
    }

    return false
}

export function isWatchedOrCompletedEntry(entry?: { status?: string | null } | null): boolean {
    return !!entry?.status && WATCHED_OR_COMPLETED_STATUSES.has(entry.status)
}

export function isWatchedForFavoriteSequel(entry?: { status?: string | null } | null): boolean {
    return !!entry?.status && FAVORITE_FRANCHISE_STATUSES.has(entry.status)
}

export function isFavoriteSeriesSequel(
    media: MediaWithRelations,
    ctx: {
        watchedIds: ReadonlySet<number>
        watchedRelatedIds: ReadonlySet<number>
        interestedIds: ReadonlySet<number>
    },
): boolean {
    if (ctx.interestedIds.has(media.id)) return true
    if (ctx.watchedRelatedIds.has(media.id)) return true

    const edges = media.relations?.edges
    if (!edges?.length) return false

    for (const edge of edges) {
        if (!edge || !edge.relationType || !FRANCHISE_EDGE_TYPES.has(edge.relationType)) continue
        const node = edge.node
        if (!node || node.type !== "ANIME" || node.format === "MUSIC") continue
        if (
            ctx.watchedIds.has(node.id) ||
            ctx.interestedIds.has(node.id) ||
            ctx.watchedRelatedIds.has(node.id)
        ) {
            return true
        }
    }

    return false
}

export function applySearchSeasonFilter<T extends MediaWithRelations>(
    items: readonly T[],
    opts: {
        seriesSeason: SeriesSeasonFilter
        includeWatched: boolean
        userListData: Record<string, { status?: string | null } | undefined>
        watchedIds: ReadonlySet<number>
        watchedRelatedIds: ReadonlySet<number>
        interestedIds: ReadonlySet<number>
    },
): { items: T[]; filteredOutCount: number } {
    if (opts.seriesSeason === "all") {
        return { items: [...items], filteredOutCount: 0 }
    }

    const result: T[] = []
    let filteredOutCount = 0

    for (const item of items) {
        if (!opts.includeWatched && isWatchedOrCompletedEntry(opts.userListData[String(item.id)])) {
            filteredOutCount++
            continue
        }

        const isSequel = hasPriorAnimePrequel(item)
        let keep = true
        if (opts.seriesSeason === "s1") {
            keep = !isSequel
        } else if (opts.seriesSeason === "s2plus") {
            keep = isSequel
        } else if (opts.seriesSeason === "s1_favorite") {
            keep = !isSequel || isFavoriteSeriesSequel(item, {
                watchedIds: opts.watchedIds,
                watchedRelatedIds: opts.watchedRelatedIds,
                interestedIds: opts.interestedIds,
            })
        }

        if (keep) {
            result.push(item)
        } else {
            filteredOutCount++
        }
    }

    return { items: result, filteredOutCount }
}
