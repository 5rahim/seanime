import { describe, expect, it } from "vitest"
import { applyNotInterestedToAnimeList, normalizeNotInterestedState } from "./not-interested"

describe("not-interested native synergy", () => {
    it("hides not-interested anime and stable-sorts interested anime first", () => {
        const state = normalizeNotInterestedState({
            active: true,
            enabled: true,
            hide: true,
            interestedFirst: true,
            interestedIds: [3, 5],
            notInterestedIds: [2, 4],
        })

        const input = [
            { id: 1, title: "Score 90" },
            { id: 2, title: "Hidden A" },
            { id: 3, title: "Interested A" },
            { id: 4, title: "Hidden B" },
            { id: 5, title: "Interested B" },
            { id: 3, title: "Duplicate Interested A" },
            { id: 6, title: "Score 70" },
        ]

        const result = applyNotInterestedToAnimeList(input, state, { sortInterestedFirst: true })

        expect(result.items.map(i => i.id)).toEqual([3, 5, 1, 6])
        expect(result.hiddenCount).toBe(2)
        expect(result.interestedCount).toBe(2)
    })

    it("keeps not-interested anime visible when hide or enabled is off", () => {
        const disabledState = normalizeNotInterestedState({
            active: true,
            enabled: false,
            hide: true,
            interestedFirst: true,
            interestedIds: [3],
            notInterestedIds: [2],
        })

        const result = applyNotInterestedToAnimeList([{ id: 1 }, { id: 2 }, { id: 3 }], disabledState, {
            sortInterestedFirst: true,
        })

        expect(result.items.map(i => i.id)).toEqual([3, 1, 2])
        expect(result.hiddenCount).toBe(0)
    })

    it("is a no-op (besides dedupe) when plugin is inactive", () => {
        const state = normalizeNotInterestedState(null)
        const result = applyNotInterestedToAnimeList([{ id: 1 }, { id: 2 }, { id: 3 }], state, {
            sortInterestedFirst: true,
        })

        expect(result.items.map(i => i.id)).toEqual([1, 2, 3])
        expect(result.hiddenCount).toBe(0)
        expect(result.interestedCount).toBe(0)
    })
})
