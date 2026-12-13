import { describe, expect, it } from "vitest"
import {
    applySearchSeasonFilter,
    hasPriorAnimePrequel,
    isDateStrictlyAfter,
    isWatchedForFavoriteSequel,
    isWatchedOrCompletedEntry,
    type MediaWithRelations,
} from "./search-season-filter"

function makeMedia(
    id: number,
    edges: MediaWithRelations["relations"] extends infer _R ? NonNullable<NonNullable<MediaWithRelations["relations"]>["edges"]> : never = [],
    startDate: MediaWithRelations["startDate"] = { year: 2024, month: 4, day: 1 },
): MediaWithRelations {
    return {
        id,
        startDate,
        relations: { edges },
    }
}

describe("isDateStrictlyAfter", () => {
    it("compares years, months, and days at shared precision", () => {
        expect(isDateStrictlyAfter({ year: 2021, month: 12, day: 24 }, { year: 2020, month: 10, day: 3 })).toBe(true)
        expect(isDateStrictlyAfter({ year: 2020, month: 10, day: 3 }, { year: 2021, month: 12, day: 24 })).toBe(false)
        expect(isDateStrictlyAfter({ year: 2024, month: 7 }, { year: 2024, month: 4 })).toBe(true)
        expect(isDateStrictlyAfter({ year: 2024 }, { year: 2024 })).toBe(false)
        expect(isDateStrictlyAfter(undefined, { year: 2024 })).toBe(false)
    })
})

describe("hasPriorAnimePrequel", () => {
    it("treats standalone shows and manga adaptations as S1", () => {
        expect(hasPriorAnimePrequel(makeMedia(1, []))).toBe(false)
        expect(hasPriorAnimePrequel(makeMedia(2, [
            { relationType: "ADAPTATION", node: { id: 99, type: "MANGA", format: "MANGA", startDate: { year: 2018 } } },
        ]))).toBe(false)
    })

    it("detects standard S2+ prequels including upcoming S2 with prior S1", () => {
        expect(hasPriorAnimePrequel(makeMedia(10, [
            { relationType: "PREQUEL", node: { id: 9, type: "ANIME", format: "TV", startDate: { year: 2022, month: 4, day: 1 } } },
        ], { year: 2024, month: 10, day: 5 }))).toBe(true)

        expect(hasPriorAnimePrequel(makeMedia(11, [
            { relationType: "PREQUEL", node: { id: 9, type: "ANIME", format: "TV", startDate: { year: 2022 } } },
        ], undefined))).toBe(true)
    })

    it("ignores retroactive chronological prequel movies released after S1", () => {
        // e.g. JJK S1 (Oct 2020) listing JJK 0 (Dec 2021) as PREQUEL
        expect(hasPriorAnimePrequel(makeMedia(20, [
            { relationType: "PREQUEL", node: { id: 21, type: "ANIME", format: "MOVIE", startDate: { year: 2021, month: 12, day: 24 } } },
        ], { year: 2020, month: 10, day: 3 }))).toBe(false)
    })

    it("ignores SPECIAL prequels and MUSIC videos", () => {
        expect(hasPriorAnimePrequel(makeMedia(30, [
            { relationType: "PREQUEL", node: { id: 31, type: "ANIME", format: "SPECIAL", startDate: { year: 2023 } } },
            { relationType: "PREQUEL", node: { id: 32, type: "ANIME", format: "MUSIC", startDate: { year: 2023 } } },
        ], { year: 2024 }))).toBe(false)
    })
})

describe("entry status helpers", () => {
    it("treats watched/completed/paused/dropped as watched for exclusion, and keeps planning", () => {
        expect(isWatchedOrCompletedEntry({ status: "COMPLETED" })).toBe(true)
        expect(isWatchedOrCompletedEntry({ status: "CURRENT" })).toBe(true)
        expect(isWatchedOrCompletedEntry({ status: "REPEATING" })).toBe(true)
        expect(isWatchedOrCompletedEntry({ status: "PAUSED" })).toBe(true)
        expect(isWatchedOrCompletedEntry({ status: "DROPPED" })).toBe(true)
        expect(isWatchedOrCompletedEntry({ status: "PLANNING" })).toBe(false)
        expect(isWatchedOrCompletedEntry(undefined)).toBe(false)

        expect(isWatchedForFavoriteSequel({ status: "COMPLETED" })).toBe(true)
        expect(isWatchedForFavoriteSequel({ status: "DROPPED" })).toBe(false)
        expect(isWatchedForFavoriteSequel({ status: "PLANNING" })).toBe(false)
    })
})

describe("applySearchSeasonFilter", () => {
    const s1New = makeMedia(1, [])
    const s1Completed = makeMedia(2, [])
    const s1Planning = makeMedia(3, [])
    const s2WatchedFranchise = makeMedia(12, [
        { relationType: "PREQUEL", node: { id: 2, type: "ANIME", format: "TV", startDate: { year: 2020 } } },
    ], { year: 2023 })
    const s3WatchedFranchise = makeMedia(13, [
        { relationType: "PREQUEL", node: { id: 12, type: "ANIME", format: "TV", startDate: { year: 2023 } } },
    ], { year: 2025 })
    const s2Interested = makeMedia(22, [
        { relationType: "PREQUEL", node: { id: 21, type: "ANIME", format: "TV", startDate: { year: 2022 } } },
    ], { year: 2024 })
    const s2Unrelated = makeMedia(32, [
        { relationType: "PREQUEL", node: { id: 31, type: "ANIME", format: "TV", startDate: { year: 2021 } } },
    ], { year: 2024 })
    const s2OfDropped = makeMedia(42, [
        { relationType: "PREQUEL", node: { id: 41, type: "ANIME", format: "TV", startDate: { year: 2021 } } },
    ], { year: 2024 })

    const all = [s1New, s1Completed, s1Planning, s2WatchedFranchise, s3WatchedFranchise, s2Interested, s2Unrelated, s2OfDropped]
    const baseOpts = {
        userListData: {
            "2": { status: "COMPLETED" },
            "3": { status: "PLANNING" },
            "41": { status: "DROPPED" },
        },
        watchedIds: new Set([2]),
        // 12 is directly related to watched anime 2, allowing 2-hop match to 13 (S3)
        watchedRelatedIds: new Set([12]),
        interestedIds: new Set([21]),
    }

    it("passes through everything when set to all", () => {
        const res = applySearchSeasonFilter(all, { ...baseOpts, seriesSeason: "all", includeWatched: false })
        expect(res.items.map(i => i.id)).toEqual(all.map(i => i.id))
        expect(res.filteredOutCount).toBe(0)
    })

    it("filters S1 only without watched, and restores watched when includeWatched is true", () => {
        const unwatched = applySearchSeasonFilter(all, { ...baseOpts, seriesSeason: "s1", includeWatched: false })
        expect(unwatched.items.map(i => i.id)).toEqual([1, 3])
        expect(unwatched.filteredOutCount).toBe(6)

        const withWatched = applySearchSeasonFilter(all, { ...baseOpts, seriesSeason: "s1", includeWatched: true })
        expect(withWatched.items.map(i => i.id)).toEqual([1, 2, 3])
        expect(withWatched.filteredOutCount).toBe(5)
    })

    it("filters S2+ only", () => {
        const res = applySearchSeasonFilter(all, { ...baseOpts, seriesSeason: "s2plus", includeWatched: false })
        expect(res.items.map(i => i.id)).toEqual([12, 13, 22, 32, 42])
    })

    it("filters S1 + Favorite to keep S1, watched-franchise S2/S3, and interested-franchise S2, excluding dropped/unrelated S2", () => {
        const res = applySearchSeasonFilter(all, { ...baseOpts, seriesSeason: "s1_favorite", includeWatched: false })
        expect(res.items.map(i => i.id)).toEqual([1, 3, 12, 13, 22])
        expect(res.filteredOutCount).toBe(3)
    })
})
