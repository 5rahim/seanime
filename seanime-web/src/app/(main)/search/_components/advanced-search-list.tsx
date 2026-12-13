import { useGetAnimeCollectionRelations } from "@/api/hooks/anilist.hooks"
import { __anilist_userAnimeListDataAtom } from "@/app/(main)/_atoms/anilist.atoms"
import { MediaCardLazyGrid } from "@/app/(main)/_features/media/_components/media-card-grid"
import { MediaEntryCard } from "@/app/(main)/_features/media/_components/media-entry-card"
import { applyNotInterestedToAnimeList } from "@/app/(main)/_features/not-interested/not-interested"
import { useNotInterestedState } from "@/app/(main)/_features/not-interested/use-not-interested"
import { __advancedSearch_paramsAtom } from "@/app/(main)/search/_lib/advanced-search.atoms"
import { useAnilistAdvancedSearch } from "@/app/(main)/search/_lib/handle-advanced-search"
import {
    applySearchSeasonFilter,
    isWatchedForFavoriteSequel,
} from "@/app/(main)/search/_lib/search-season-filter"
import { isTitleFilterBypassActive } from "@/app/(main)/search/_lib/search-title-bypass"
import { Button } from "@/components/ui/button"
import { cn } from "@/components/ui/core/styling"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { useAtomValue } from "jotai/react"
import React from "react"
import { AiOutlinePlusCircle } from "react-icons/ai"

const AUTO_FILL_VISIBLE_BATCH = 24
const AUTO_FILL_MAX_EXTRA_PAGES = 3

export function AdvancedSearchList() {

    const { isLoading, isFetchingNextPage, data, fetchNextPage, hasNextPage, type, error, retry } = useAnilistAdvancedSearch()
    const params = useAtomValue(__advancedSearch_paramsAtom)
    const notInterested = useNotInterestedState()
    const userListData = useAtomValue(__anilist_userAnimeListDataAtom)
    const bypassFilters = isTitleFilterBypassActive(params)

    const needFavoriteRelations = type === "anime" && !bypassFilters && params.seriesSeason === "s1_favorite"
    const { data: collectionRelations } = useGetAnimeCollectionRelations(needFavoriteRelations)

    const watchedIds = React.useMemo(() => {
        const set = new Set<number>(collectionRelations?.watchedIds ?? [])
        for (const [idStr, entry] of Object.entries(userListData)) {
            if (isWatchedForFavoriteSequel(entry)) {
                const id = Number(idStr)
                if (Number.isFinite(id) && id > 0) set.add(id)
            }
        }
        return set
    }, [collectionRelations?.watchedIds, userListData])

    const watchedRelatedIds = React.useMemo(
        () => new Set<number>(collectionRelations?.watchedRelatedIds ?? []),
        [collectionRelations?.watchedRelatedIds],
    )

    const rawItems = React.useMemo(
        () => data?.pages.filter(Boolean).flatMap(n => n.Page?.media).filter(Boolean) ?? [],
        [data],
    )

    const { items, hiddenCount, seasonFilteredCount } = React.useMemo(() => {
        if (type !== "anime" || bypassFilters) {
            return { items: rawItems, hiddenCount: 0, seasonFilteredCount: 0 }
        }
        const niResult = applyNotInterestedToAnimeList(rawItems, notInterested, { sortInterestedFirst: true })
        const seasonResult = applySearchSeasonFilter(niResult.items, {
            seriesSeason: params.seriesSeason ?? "all",
            includeWatched: !!params.includeWatched,
            userListData,
            watchedIds,
            watchedRelatedIds,
            interestedIds: notInterested.interestedSet,
        })
        return {
            items: seasonResult.items,
            hiddenCount: niResult.hiddenCount,
            seasonFilteredCount: seasonResult.filteredOutCount,
        }
    }, [rawItems, notInterested, type, bypassFilters, params.seriesSeason, params.includeWatched, userListData, watchedIds, watchedRelatedIds])

    const autoFillGoalRef = React.useRef<{ targetVisible: number; remaining: number }>({
        targetVisible: AUTO_FILL_VISIBLE_BATCH,
        remaining: AUTO_FILL_MAX_EXTRA_PAGES,
    })

    // Reset auto-fill budget whenever the user changes search filters.
    const filterKey = React.useMemo(() => JSON.stringify(params), [params])
    React.useEffect(() => {
        autoFillGoalRef.current = {
            targetVisible: AUTO_FILL_VISIBLE_BATCH,
            remaining: AUTO_FILL_MAX_EXTRA_PAGES,
        }
    }, [filterKey])

    const filteringActive = type === "anime" && !bypassFilters && (
        (notInterested.active && notInterested.enabled && notInterested.hide) ||
        (params.seriesSeason ?? "all") !== "all"
    )
    const totalFilteredOut = hiddenCount + seasonFilteredCount

    // If client-side filtering leaves a freshly loaded batch sparse, automatically pull
    // up to a few additional pages so the user sees a useful batch without mashing Load more.
    React.useEffect(() => {
        if (!filteringActive || !data?.pages.length || isLoading || isFetchingNextPage || !hasNextPage || error) {
            return
        }
        const goal = autoFillGoalRef.current
        if (totalFilteredOut > 0 && items.length < goal.targetVisible && goal.remaining > 0) {
            goal.remaining -= 1
            void fetchNextPage()
        }
    }, [filteringActive, data?.pages.length, isLoading, isFetchingNextPage, hasNextPage, error, totalFilteredOut, items.length, fetchNextPage])

    const handleLoadMore = React.useCallback(() => {
        if (isFetchingNextPage || !hasNextPage) return
        autoFillGoalRef.current = {
            targetVisible: items.length + AUTO_FILL_VISIBLE_BATCH,
            remaining: AUTO_FILL_MAX_EXTRA_PAGES,
        }
        void fetchNextPage()
    }, [isFetchingNextPage, hasNextPage, items.length, fetchNextPage])

    return <>
        {!!items.length && <MediaCardLazyGrid itemCount={items.length}>
            {items.map(media => (
                <MediaEntryCard
                    key={`${media.id}`}
                    media={media}
                    showLibraryBadge={true}
                    showTrailer
                    showDonghuaBadge={type === "anime"}
                    type={type}
                />
            ))}
        </MediaCardLazyGrid>}
        {(isLoading || isFetchingNextPage) && <LoadingSpinner />}
        {error && !items.length && <div role="alert" className="flex items-center gap-3">
            Search failed. <Button size="sm" intent="gray-outline" onClick={() => void retry()}>Retry</Button>
        </div>}
        {data && !error && !isFetchingNextPage && !items.length && (
            <p className="text-[--muted]">
                {totalFilteredOut > 0
                    ? `All ${totalFilteredOut} loaded ${totalFilteredOut === 1 ? "title was" : "titles were"} filtered out (${seasonFilteredCount > 0 ? `${seasonFilteredCount} by season/watched` : ""}${seasonFilteredCount > 0 && hiddenCount > 0 ? ", " : ""}${hiddenCount > 0 ? `${hiddenCount} Not Interested` : ""}).`
                    : "No titles match these filters."}
            </p>
        )}
        {totalFilteredOut > 0 && !!items.length && (
            <p className="pt-6 text-center text-xs text-[--muted]">
                {[
                    seasonFilteredCount > 0 ? `${seasonFilteredCount} filtered out by season/watched` : null,
                    hiddenCount > 0 ? `${hiddenCount} not interested ${hiddenCount === 1 ? "title" : "titles"} hidden` : null,
                ].filter(Boolean).join(" · ")}
            </p>
        )}
        {!!rawItems.length && hasNextPage && !isFetchingNextPage &&
            <div
                data-advanced-search-list-load-more-container
                className={cn(
                    "relative flex flex-col rounded-[--radius-md] animate-none",
                    "cursor-pointer border border-none text-[--muted] hover:text-white pt-16 items-center gap-2 transition",
                )}
                onClick={handleLoadMore}
            >
                <AiOutlinePlusCircle className="text-4xl" />
                <p className="text-lg font-medium">Load more</p>
            </div>}
    </>
}
