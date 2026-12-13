import { buildSeaQuery } from "@/api/client/requests"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { AL_ListAnime, AL_ListManga } from "@/api/generated/types"
import { serverAuthTokenAtom } from "@/app/(main)/_atoms/server-status.atoms"
import { __advancedSearch_paramsAtom } from "@/app/(main)/search/_lib/advanced-search.atoms"
import {
    buildAnimeSearchVariables,
    buildMangaSearchVariables,
} from "@/app/(main)/search/_lib/search-title-bypass"
import { useInfiniteQuery } from "@tanstack/react-query"
import { useAtomValue } from "jotai/react"
import React from "react"

export function useAnilistAdvancedSearch() {

    const params = useAtomValue(__advancedSearch_paramsAtom)
    const password = useAtomValue(serverAuthTokenAtom)
    const queryParams = React.useMemo(() => {
        const { seriesSeason: _seriesSeason, includeWatched: _includeWatched, ...rest } = params
        return rest
    }, [params])

    const {
        isLoading: isLoading1,
        isFetchingNextPage: isFetchingNextPage1,
        data: data1,
        error: animeError,
        refetch: retryAnime,
        fetchNextPage: fetchNextPage1,
        hasNextPage: hasNextPage1,
    } = useInfiniteQuery({
        queryKey: ["advanced-search-anime", queryParams],
        initialPageParam: 1,
        queryFn: async ({ pageParam }) => {
            const variables = buildAnimeSearchVariables(queryParams as typeof params, pageParam)

            return buildSeaQuery<AL_ListAnime>({
                endpoint: API_ENDPOINTS.ANILIST.AnilistListAnime.endpoint,
                method: "POST",
                data: variables,
                password: password,
            })
        },
        getNextPageParam: (lastPage, pages) => {
            const curr = lastPage?.Page?.pageInfo?.currentPage
            const hasNext = lastPage?.Page?.pageInfo?.hasNextPage
            // console.log("lastPage", lastPage, "pages", pages, "curr", curr, "hasNext", hasNext, "nextPage", (!!curr && hasNext) ? pages.length + 1
            // : undefined)
            return (!!curr && hasNext) ? pages.length + 1 : undefined
        },
        enabled: queryParams.active && queryParams.type === "anime",
        refetchOnMount: true,
    })

    const {
        isLoading: isLoading2,
        isFetchingNextPage: isFetchingNextPage2,
        data: data2,
        error: mangaError,
        refetch: retryManga,
        fetchNextPage: fetchNextPage2,
        hasNextPage: hasNextPage2,
    } = useInfiniteQuery({
        queryKey: ["advanced-search-manga", queryParams],
        initialPageParam: 1,
        queryFn: async ({ pageParam }) => {
            const variables = buildMangaSearchVariables(queryParams as typeof params, pageParam)

            return buildSeaQuery<AL_ListManga>({
                endpoint: API_ENDPOINTS.MANGA.AnilistListManga.endpoint,
                method: "POST",
                data: variables,
                password: password,
            })
        },
        getNextPageParam: (lastPage, pages) => {
            const curr = lastPage?.Page?.pageInfo?.currentPage
            const hasNext = lastPage?.Page?.pageInfo?.hasNextPage
            // console.log("lastPage", lastPage, "pages", pages, "curr", curr, "hasNext", hasNext, "nextPage", (!!curr && hasNext) ? pages.length + 1
            // : undefined)
            return (!!curr && hasNext) ? pages.length + 1 : undefined
        },
        enabled: queryParams.active && queryParams.type === "manga",
        refetchOnMount: true,
    })

    const isLoading = React.useMemo(() => params.type === "anime" ? isLoading1 : isLoading2, [isLoading1, isLoading2, params.type])
    const isFetchingNextPage = React.useMemo(
        () => params.type === "anime" ? isFetchingNextPage1 : isFetchingNextPage2,
        [isFetchingNextPage1, isFetchingNextPage2, params.type],
    )
    const data = React.useMemo(() => params.type === "anime" ? data1 : data2, [data1, data2, params.type])
    const fetchNextPage = React.useMemo(() => params.type === "anime" ? fetchNextPage1 : fetchNextPage2,
        [fetchNextPage1, fetchNextPage2, params.type])
    const hasNextPage = React.useMemo(() => params.type === "anime" ? hasNextPage1 : hasNextPage2, [hasNextPage1, hasNextPage2, params.type])

    return {
        isLoading,
        isFetchingNextPage,
        data,
        fetchNextPage,
        hasNextPage,
        error: params.type === "anime" ? animeError : mangaError,
        retry: params.type === "anime" ? retryAnime : retryManga,
        type: params.type,
    }
}
