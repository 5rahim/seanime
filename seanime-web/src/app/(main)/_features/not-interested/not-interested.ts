export type NotInterestedStatePayload = {
    active: boolean
    enabled: boolean
    hide: boolean
    interestedFirst: boolean
    interestedIds: number[]
    notInterestedIds: number[]
}

export type NotInterestedState = NotInterestedStatePayload & {
    interestedSet: ReadonlySet<number>
    notInterestedSet: ReadonlySet<number>
}

export const INACTIVE_NOT_INTERESTED_PAYLOAD: NotInterestedStatePayload = {
    active: false,
    enabled: false,
    hide: false,
    interestedFirst: false,
    interestedIds: [],
    notInterestedIds: [],
}

export function normalizeNotInterestedState(payload?: NotInterestedStatePayload | null): NotInterestedState {
    if (!payload || !payload.active) {
        return {
            ...INACTIVE_NOT_INTERESTED_PAYLOAD,
            interestedSet: new Set<number>(),
            notInterestedSet: new Set<number>(),
        }
    }

    const interestedIds = Array.isArray(payload.interestedIds) ? payload.interestedIds : []
    const notInterestedIds = Array.isArray(payload.notInterestedIds) ? payload.notInterestedIds : []

    return {
        active: true,
        enabled: payload.enabled !== false,
        hide: payload.hide === true,
        interestedFirst: payload.interestedFirst === true,
        interestedIds,
        notInterestedIds,
        interestedSet: new Set(interestedIds),
        notInterestedSet: new Set(notInterestedIds),
    }
}

export function isNotInterestedHidden(state: NotInterestedState, mediaId?: number | null): boolean {
    if (!state.active || !state.enabled || !state.hide || !mediaId) return false
    return state.notInterestedSet.has(mediaId)
}

export type ApplyNotInterestedResult<T> = {
    items: T[]
    hiddenCount: number
    interestedCount: number
}

export function applyNotInterestedToAnimeList<T extends { id?: number | null }>(
    rawItems: readonly (T | null | undefined)[] | undefined | null,
    state: NotInterestedState,
    options?: {
        sortInterestedFirst?: boolean
        dedupe?: boolean
    },
): ApplyNotInterestedResult<T> {
    if (!rawItems?.length) {
        return { items: [], hiddenCount: 0, interestedCount: 0 }
    }

    const dedupe = options?.dedupe !== false
    const shouldHide = state.active && state.enabled && state.hide
    const shouldSortInterestedFirst = Boolean(options?.sortInterestedFirst && state.active && state.interestedFirst && state.interestedSet.size > 0)

    const seen = dedupe ? new Set<number>() : null
    const interested: T[] = []
    const rest: T[] = []
    let hiddenCount = 0
    let interestedCount = 0

    for (const item of rawItems) {
        if (!item) continue
        const id = item.id ?? 0
        if (seen && id > 0) {
            if (seen.has(id)) continue
            seen.add(id)
        }
        if (shouldHide && id > 0 && state.notInterestedSet.has(id)) {
            hiddenCount++
            continue
        }
        const isInterested = state.active && id > 0 && state.interestedSet.has(id)
        if (isInterested) {
            interestedCount++
        }
        if (shouldSortInterestedFirst && isInterested) {
            interested.push(item)
        } else {
            rest.push(item)
        }
    }

    return {
        items: shouldSortInterestedFirst ? [...interested, ...rest] : rest,
        hiddenCount,
        interestedCount,
    }
}
