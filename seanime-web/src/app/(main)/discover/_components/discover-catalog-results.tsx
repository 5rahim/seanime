import { AL_BaseAnime, AL_MediaSort } from "@/api/generated/types"
import { MediaCardGrid } from "@/app/(main)/_features/media/_components/media-card-grid"
import { MediaEntryCard } from "@/app/(main)/_features/media/_components/media-entry-card"
import { applyNotInterestedToAnimeList } from "@/app/(main)/_features/not-interested/not-interested"
import { useNotInterestedState } from "@/app/(main)/_features/not-interested/use-not-interested"
import { Button } from "@/components/ui/button"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { Select } from "@/components/ui/select"
import React, { useRef } from "react"

const sortOptions = [
    { value: "TRENDING_DESC", label: "Trending" },
    { value: "POPULARITY_DESC", label: "Most popular" },
    { value: "SCORE_DESC", label: "Highest rated" },
    { value: "START_DATE_DESC", label: "Newest" },
]

export function DiscoverCatalogSort({ sort, onChange }: { sort: AL_MediaSort, onChange: (value: AL_MediaSort) => void }) {
    return <Select name="Sort by" label="Sort by" options={sortOptions} value={sort} onValueChange={value => onChange(value as AL_MediaSort)} />
}

type DiscoverCatalogResultsProps = {
    media: AL_BaseAnime[]
    page: number
    hasNextPage?: boolean | null
    onPageChange: (page: number) => void
    isLoading: boolean
    isError: boolean
    onRetry: () => void
    emptyMessage: string
}

export function DiscoverCatalogResults({
    media, page, hasNextPage, onPageChange, isLoading, isError, onRetry, emptyMessage,
}: DiscoverCatalogResultsProps) {
    const resultsRef = useRef<HTMLDivElement>(null)
    const notInterested = useNotInterestedState()
    const { items: visibleMedia, hiddenCount } = React.useMemo(
        () => applyNotInterestedToAnimeList(media, notInterested),
        [media, notInterested],
    )
    const changePage = (next: number) => {
        onPageChange(next)
        resultsRef.current?.scrollIntoView({ block: "start" })
    }

    return <div ref={resultsRef} aria-busy={isLoading} className="space-y-6 scroll-mt-20">
        {isLoading ? <LoadingSpinner /> : isError ? (
            <div className="flex items-center gap-4" role="alert">
                <p>Couldn’t load these titles.</p>
                <Button intent="gray-outline" onClick={onRetry}>Retry</Button>
            </div>
        ) : visibleMedia.length > 0 ? (
            <>
                <MediaCardGrid>
                    {visibleMedia.map(anime => <MediaEntryCard key={anime.id} media={anime} type="anime" showLibraryBadge showDonghuaBadge />)}
                </MediaCardGrid>
                {hiddenCount > 0 && (
                    <p className="text-center text-xs text-[--muted]">
                        {hiddenCount} not interested {hiddenCount === 1 ? "title" : "titles"} hidden on this page
                    </p>
                )}
            </>
        ) : <p className="text-[--muted]">
            {hiddenCount > 0 ? `All ${hiddenCount} titles on this page are hidden by Not Interested.` : emptyMessage}
        </p>}
        {(hasNextPage || page > 1) && <nav aria-label="Catalog pages" className="flex items-center justify-center gap-4">
            <Button intent="gray-outline" disabled={isLoading || page === 1} onClick={() => changePage(page - 1)}>Previous</Button>
            <span aria-live="polite">Page {page}</span>
            <Button intent="gray-outline" disabled={isLoading || !hasNextPage} onClick={() => changePage(page + 1)}>Next</Button>
        </nav>}
    </div>
}
