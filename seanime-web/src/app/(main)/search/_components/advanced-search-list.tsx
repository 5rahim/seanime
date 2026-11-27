import { MediaCardLazyGrid } from "@/app/(main)/_features/media/_components/media-card-grid"
import { MediaEntryCard } from "@/app/(main)/_features/media/_components/media-entry-card"
import { useAnilistAdvancedSearch } from "@/app/(main)/search/_lib/handle-advanced-search"
import { cn } from "@/components/ui/core/styling"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { Button } from "@/components/ui/button"
import React from "react"
import { AiOutlinePlusCircle } from "react-icons/ai"

export function AdvancedSearchList() {

    const { isLoading, data, fetchNextPage, hasNextPage, type, error, retry } = useAnilistAdvancedSearch()

    const items = data?.pages.filter(Boolean).flatMap(n => n.Page?.media).filter(Boolean)

    return <>
        {!!items?.length && <MediaCardLazyGrid itemCount={items.length}>
            {items?.map(media => (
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
        {isLoading && <LoadingSpinner />}
        {error && !items?.length && <div role="alert" className="flex items-center gap-3">
            Search failed. <Button size="sm" intent="gray-outline" onClick={() => void retry()}>Retry</Button>
        </div>}
        {data && !error && !items?.length && <p>No titles match these filters.</p>}
        {!!items?.length && hasNextPage &&
            <div
                data-advanced-search-list-load-more-container
                className={cn(
                    "relative flex flex-col rounded-[--radius-md] animate-none",
                    "cursor-pointer border border-none text-[--muted] hover:text-white pt-24 items-center gap-2 transition",
                )}
                onClick={() => fetchNextPage()}
            >
                <AiOutlinePlusCircle className="text-4xl" />
                <p className="text-lg font-medium">Load more</p>
            </div>}
    </>
}
