import { type AdvancedSearchParams } from "./advanced-search.atoms"
import {
    buildAnimeSearchVariables,
    buildMangaSearchVariables,
    isTitleFilterBypassActive,
} from "./search-title-bypass"
import { describe, expect, it } from "vitest"

function makeParams(overrides: Partial<AdvancedSearchParams> = {}): AdvancedSearchParams {
    return {
        active: true,
        title: "Summer Pockets",
        titleBypassFilters: false,
        sorting: null,
        genre: ["Action"],
        tags: ["Time Travel"],
        status: ["RELEASING"],
        format: "TV",
        season: "FALL",
        year: "2026",
        minScore: "75",
        isAdult: false,
        countryOfOrigin: "JP",
        animeOrigin: "JP",
        seriesSeason: "s1",
        includeWatched: false,
        studio: { id: 1, name: "feel." } as any,
        mainStudioOnly: true,
        type: "anime",
        ...overrides,
    }
}

describe("search-title-bypass", () => {
    it("isTitleFilterBypassActive requires both flag and non-empty trimmed title", () => {
        expect(isTitleFilterBypassActive({ title: "Summer Pockets", titleBypassFilters: true })).toBe(true)
        expect(isTitleFilterBypassActive({ title: "Summer Pockets", titleBypassFilters: false })).toBe(false)
        expect(isTitleFilterBypassActive({ title: "   ", titleBypassFilters: true })).toBe(false)
        expect(isTitleFilterBypassActive({ title: null, titleBypassFilters: true })).toBe(false)
    })

    it("buildAnimeSearchVariables keeps sidebar filters when bypass is off and drops them when bypass is on", () => {
        const filtered = buildAnimeSearchVariables(makeParams({ titleBypassFilters: false }), 1)
        expect(filtered.search).toBe("Summer Pockets")
        expect(filtered.season).toBe("FALL")
        expect(filtered.seasonYear).toBe(2026)
        expect(filtered.genres).toEqual(["Action"])
        expect(filtered.tags).toEqual(["Time Travel"])
        expect(filtered.formats).toEqual(["TV"])
        expect(filtered.studioId).toBe(1)
        expect(filtered.mainStudioOnly).toBe(true)
        expect(filtered.averageScore_greater).toBe(75)
        expect(filtered.status).toEqual(["RELEASING"])
        expect(filtered.countryOfOrigin).toBe("JP")

        const bypassed = buildAnimeSearchVariables(makeParams({ titleBypassFilters: true, isAdult: true }), 2)
        expect(bypassed).toEqual({
            page: 2,
            perPage: 48,
            search: "Summer Pockets",
            sort: ["SEARCH_MATCH", "POPULARITY_DESC"],
            isAdult: true,
            includeRelations: true,
        })
    })

    it("buildMangaSearchVariables drops filters when bypass is active", () => {
        const filtered = buildMangaSearchVariables(makeParams({ type: "manga", titleBypassFilters: false }), 1)
        expect(filtered.genres).toEqual(["Action"])
        expect(filtered.year).toBe(2026)
        expect(filtered.countryOfOrigin).toBe("JP")

        const bypassed = buildMangaSearchVariables(makeParams({ type: "manga", titleBypassFilters: true }), 1)
        expect(bypassed).toEqual({
            page: 1,
            perPage: 48,
            search: "Summer Pockets",
            sort: ["SEARCH_MATCH", "POPULARITY_DESC"],
            isAdult: false,
        })
    })
})
