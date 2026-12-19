import { AL_AnimeCollection, AL_MediaListStatus } from "@/api/generated/types"

function normalizeListNames(names: Array<string | null | undefined>): string[] {
    const out: string[] = []
    const seen = new Set<string>()
    for (const raw of names) {
        const name = raw?.trim()
        if (!name || seen.has(name)) continue
        seen.add(name)
        out.push(name)
    }
    return out
}

/**
 * Returns the custom list names that currently contain the given mediaId in the raw AniList collection.
 */
export function getMediaCustomLists(rawCollection: AL_AnimeCollection | undefined, mediaId: number | undefined): string[] {
    if (!mediaId) return []
    const lists = rawCollection?.MediaListCollection?.lists ?? []
    const matched: string[] = []
    for (const list of lists) {
        if (!list?.isCustomList || !list.name) continue
        const found = list.entries?.some(entry => entry?.media?.id === mediaId)
        if (found) {
            matched.push(list.name)
        }
    }
    return normalizeListNames(matched)
}

/**
 * Combines configured viewer custom list names (including empty lists) with any custom lists
 * returned in the raw AniList collection, preserving order without duplicates.
 */
export function mergeCustomListNames(
    viewerCustomLists: string[] | undefined,
    rawCollection: AL_AnimeCollection | undefined,
): string[] {
    const collectionCustomNames = (rawCollection?.MediaListCollection?.lists ?? [])
        .filter(list => Boolean(list?.isCustomList && list?.name))
        .map(list => list!.name!)

    return normalizeListNames([...(viewerCustomLists ?? []), ...collectionCustomNames])
}

/**
 * Returns a new custom list selection array with listName added or removed.
 */
export function toggleCustomListName(current: string[], listName: string): string[] {
    const trimmed = listName.trim()
    const normalized = normalizeListNames(current)
    if (!trimmed) return normalized
    if (normalized.includes(trimmed)) {
        return normalized.filter(name => name !== trimmed)
    }
    return [...normalized, trimmed]
}

export type UpdateAnilistCustomListsPayload = {
    mediaId: number
    customLists: string[]
    status?: AL_MediaListStatus
    type: "anime" | "manga"
}

export function buildCustomListsMutationPayload(params: {
    mediaId: number
    currentLists: string[]
    listName: string
    hasExistingEntry: boolean
    type?: "anime" | "manga"
}): {
    nextLists: string[]
    added: boolean
    autoAddedToPlanning: boolean
    payload: UpdateAnilistCustomListsPayload
} {
    const normalizedCurrent = normalizeListNames(params.currentLists)
    const nextLists = toggleCustomListName(normalizedCurrent, params.listName)
    const added = nextLists.length > normalizedCurrent.length
    const autoAddedToPlanning = !params.hasExistingEntry && added
    const type = params.type ?? "anime"

    return {
        nextLists,
        added,
        autoAddedToPlanning,
        payload: {
            mediaId: params.mediaId,
            customLists: nextLists,
            status: autoAddedToPlanning ? "PLANNING" : undefined,
            type,
        },
    }
}

export function hasCustomListName(lists: string[], name: string): boolean {
    const normalized = name.trim().toLowerCase()
    return lists.some(list => list.trim().toLowerCase() === normalized)
}
