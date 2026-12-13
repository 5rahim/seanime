import { animeOriginVariables } from "../../discover/_lib/discover-origin"
import { selectedAnimeFormats } from "./advanced-search-constants"
import {
    __advancedSearch_getValue,
    type AdvancedSearchParams,
} from "./advanced-search.atoms"

/**
 * Returns true when the user triggered a general title search (pressing Enter)
 * that should ignore all active sidebar and client-side filters.
 */
export function isTitleFilterBypassActive(
    params: Pick<AdvancedSearchParams, "title" | "titleBypassFilters">,
): boolean {
    return Boolean(params.titleBypassFilters && params.title && params.title.trim().length > 0)
}

export function buildAnimeSearchVariables(params: AdvancedSearchParams, pageParam: number) {
    if (isTitleFilterBypassActive(params)) {
        return {
            page: pageParam,
            perPage: 48,
            search: params.title!.trim(),
            sort: ["SEARCH_MATCH", "POPULARITY_DESC"],
            isAdult: params.isAdult,
            includeRelations: true,
        }
    }

    return {
        page: pageParam,
        perPage: 48,
        formats: selectedAnimeFormats(params.format),
        search: (params.title === null || params.title === "") ? undefined : params.title,
        genres: __advancedSearch_getValue(params.genre),
        tags: __advancedSearch_getValue(params.tags),
        season: __advancedSearch_getValue(params.season),
        seasonYear: __advancedSearch_getValue(params.year),
        averageScore_greater: __advancedSearch_getValue(params.minScore) !== undefined
            ? __advancedSearch_getValue(params.minScore)
            : undefined,
        sort: (params.title?.length && params.title.length > 0)
            ? ["SEARCH_MATCH", ...(__advancedSearch_getValue(params.sorting) || ["SCORE_DESC"])]
            : (__advancedSearch_getValue(params.sorting) || ["SCORE_DESC"]),
        status: params.sorting?.includes("START_DATE_DESC")
            ? (__advancedSearch_getValue(params.status)?.filter((n: string) => n !== "NOT_YET_RELEASED") || ["FINISHED", "RELEASING"])
            : __advancedSearch_getValue(params.status),
        isAdult: params.isAdult,
        ...animeOriginVariables(params.animeOrigin),
        studioId: params.studio?.id,
        mainStudioOnly: params.studio ? params.mainStudioOnly : undefined,
        includeRelations: true,
    }
}

export function buildMangaSearchVariables(params: AdvancedSearchParams, pageParam: number) {
    if (isTitleFilterBypassActive(params)) {
        return {
            page: pageParam,
            perPage: 48,
            search: params.title!.trim(),
            sort: ["SEARCH_MATCH", "POPULARITY_DESC"],
            isAdult: params.isAdult,
        }
    }

    return {
        page: pageParam,
        perPage: 48,
        search: (params.title === null || params.title === "") ? undefined : params.title,
        genres: __advancedSearch_getValue(params.genre),
        tags: __advancedSearch_getValue(params.tags),
        year: __advancedSearch_getValue(params.year),
        format: __advancedSearch_getValue(params.format)?.toUpperCase(),
        averageScore_greater: __advancedSearch_getValue(params.minScore) !== undefined
            ? __advancedSearch_getValue(params.minScore)
            : undefined,
        sort: (params.title?.length && params.title.length > 0)
            ? ["SEARCH_MATCH", ...(__advancedSearch_getValue(params.sorting) || ["SCORE_DESC"])]
            : (__advancedSearch_getValue(params.sorting) || ["SCORE_DESC"]),
        status: params.sorting?.includes("START_DATE_DESC")
            ? (__advancedSearch_getValue(params.status)?.filter((n: string) => n !== "NOT_YET_RELEASED") || ["FINISHED", "RELEASING"])
            : __advancedSearch_getValue(params.status),
        countryOfOrigin: __advancedSearch_getValue(params.countryOfOrigin),
        isAdult: params.isAdult,
    }
}
