import { AL_MediaSeason, AL_MediaSort, AL_MediaStatus, AL_StudioSearch_Page_Studios } from "@/api/generated/types"
import type { DiscoverOrigin } from "@/app/(main)/discover/_lib/discover-origin"
import type { SeriesSeasonFilter } from "@/app/(main)/search/_lib/search-season-filter"
import { atomWithImmer } from "jotai-immer"

export type AdvancedSearchParams = {
    active: boolean
    title: string | null
    titleBypassFilters: boolean
    sorting: AL_MediaSort[] | null
    genre: string[] | null
    tags: string[] | null
    status: AL_MediaStatus[] | null
    // Search Filter+ stores this field as a string, including saved single-format searches.
    format: string | null
    season: AL_MediaSeason | null
    year: string | null
    minScore: string | null
    isAdult: boolean
    countryOfOrigin: string | null
    animeOrigin: DiscoverOrigin
    seriesSeason: SeriesSeasonFilter
    includeWatched: boolean
    studio: AL_StudioSearch_Page_Studios | null
    mainStudioOnly: boolean
    type: "anime" | "manga"
}

export const __advancedSearch_paramsAtom = atomWithImmer<AdvancedSearchParams>({
    active: true,
    title: null,
    titleBypassFilters: false,
    sorting: null,
    status: null,
    genre: null,
    tags: null,
    format: null,
    season: null,
    year: null,
    minScore: null,
    isAdult: false,
    countryOfOrigin: null,
    animeOrigin: "all",
    seriesSeason: "all",
    includeWatched: false,
    studio: null,
    mainStudioOnly: false,
    type: "anime",
})

export function __advancedSearch_getValue<T extends any>(value: T | ""): any {
    if (value === "") return undefined
    if (Array.isArray(value) && value.filter(Boolean).length === 0) return undefined
    if (typeof value === "string" && !isNaN(parseInt(value))) return Number(value)
    if (value === null) return undefined
    return value
}
