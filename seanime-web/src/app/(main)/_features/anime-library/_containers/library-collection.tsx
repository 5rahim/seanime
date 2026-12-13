import { AL_MediaListStatus, Anime_LibraryCollectionEntry, Anime_LibraryCollectionList } from "@/api/generated/types"
import { __mainLibrary_paramsAtom } from "@/app/(main)/_features/anime-library/_lib/handle-library-collection"
import { getInitialCarouselRenderCount, nextCarouselRenderCount } from "@/app/(main)/_features/anime-library/_lib/carousel-window"
import { MediaCardLazyGrid } from "@/app/(main)/_features/media/_components/media-card-grid"
import { MediaEntryCard } from "@/app/(main)/_features/media/_components/media-entry-card"
import { PageWrapper } from "@/components/shared/page-wrapper"
import { IconButton } from "@/components/ui/button"
import { Carousel, CarouselApi, CarouselContent, CarouselDotButtons } from "@/components/ui/carousel"
import { cn } from "@/components/ui/core/styling"
import { DropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { getLibraryCollectionTitle } from "@/lib/server/utils"
import { useAtom } from "jotai/react"
import React from "react"
import { LuListFilter } from "react-icons/lu"

export function LibraryCollectionLists({ collectionList, isLoading, streamingMediaIds, showStatuses, type }: {
    collectionList: Anime_LibraryCollectionList[],
    isLoading: boolean,
    streamingMediaIds: number[],
    showStatuses?: AL_MediaListStatus[],
    type: "carousel" | "grid"
}) {

    return (
        <PageWrapper
            key="library-collection-lists"
            className={type === "grid" ? "space-y-8" : "space-y-4"}
            data-library-collection-lists
            {...{
                initial: { opacity: 0, y: 60 },
                animate: { opacity: 1, y: 0 },
                exit: { opacity: 0, scale: 0.99 },
                transition: {
                    duration: 0.25,
                },
            }}>
            {collectionList.map(collection => {
                if (!collection.entries?.length) return null
                return <LibraryCollectionListItem
                    key={collection.type}
                    list={collection}
                    streamingMediaIds={streamingMediaIds}
                    showStatuses={showStatuses}
                    type={type}
                />
            })}
        </PageWrapper>
    )

}

export function LibraryCollectionFilteredLists({ collectionList, isLoading, streamingMediaIds, showStatuses, type }: {
    collectionList: Anime_LibraryCollectionList[],
    isLoading: boolean,
    streamingMediaIds: number[],
    showStatuses?: AL_MediaListStatus[],
    type: "carousel" | "grid"
}) {

    // const params = useAtomValue(__mainLibrary_paramsAtom)

    const filteredCollectionList = React.useMemo(() => {
        return collectionList.filter(collection => {
            return !showStatuses || (!!showStatuses && !!collection.type && showStatuses.includes(collection.type))
        })
    }, [collectionList, showStatuses])

    const filteredEntries = React.useMemo(
        () => filteredCollectionList?.flatMap(n => n.entries)?.filter(Boolean) as Anime_LibraryCollectionEntry[],
        [filteredCollectionList],
    )

    return (
        <PageWrapper
            key="library-filtered-lists"
            className={type === "grid" ? "space-y-8" : "space-y-4"}
            data-library-filtered-lists
            {...{
                initial: { opacity: 0, y: 60 },
                animate: { opacity: 1, y: 0 },
                exit: { opacity: 0, scale: 0.99 },
                transition: {
                    duration: 0.25,
                },
            }}>
            {type === "grid" && <MediaCardLazyGrid itemCount={filteredCollectionList?.flatMap(n => n.entries)?.length ?? 0}>
                {filteredCollectionList?.flatMap(n => n.entries)?.filter(Boolean)?.map(entry => {
                    return <LibraryCollectionEntryItem key={entry.mediaId} entry={entry} streamingMediaIds={streamingMediaIds} type={type} />
                })}
            </MediaCardLazyGrid>}
            {type === "carousel" && <LibraryCollectionCarousel entries={filteredEntries} streamingMediaIds={streamingMediaIds} />}
        </PageWrapper>
    )

}

export const LibraryCollectionListItem = React.memo(({ list, streamingMediaIds, showStatuses, type }: {
    list: Anime_LibraryCollectionList,
    streamingMediaIds: number[],
    showStatuses?: AL_MediaListStatus[],
    type: "carousel" | "grid"
}) => {

    const isCurrentlyWatching = list.type === "CURRENT"

    const [params, setParams] = useAtom(__mainLibrary_paramsAtom)

    if (!!showStatuses && !!list.type && !showStatuses.includes(list.type)) return null

    return (
        <React.Fragment key={list.type}>
            <div className="flex gap-3 items-center" data-library-collection-list-item-header data-list-type={list.type}>
                <h2
                    className={cn(
                        "p-0 m-0",
                    )}
                >{getLibraryCollectionTitle(list.type)}</h2>
                {type === "grid" && <div className="flex flex-1"></div>}
                {isCurrentlyWatching && <DropdownMenu
                    trigger={<IconButton
                        intent="white-basic"
                        size="xs"
                        className="mt-1"
                        icon={<LuListFilter />}
                    />}
                >
                    <DropdownMenuItem
                        onClick={() => {
                            setParams(draft => {
                                draft.continueWatchingOnly = !draft.continueWatchingOnly
                                return
                            })
                        }}
                    >
                        {params.continueWatchingOnly ? "Show all" : "Show unwatched only"}
                    </DropdownMenuItem>
                </DropdownMenu>}
            </div>
            {type === "grid" && <MediaCardLazyGrid
                itemCount={list?.entries?.length || 0}
                data-library-collection-list-item-media-card-lazy-grid
                data-list-type={list.type}
            >
                {list.entries?.map(entry => {
                    return <LibraryCollectionEntryItem key={entry.mediaId} entry={entry} streamingMediaIds={streamingMediaIds} type={type} />
                })}
            </MediaCardLazyGrid>}
            {type === "carousel" && <LibraryCollectionCarousel entries={list.entries ?? []} streamingMediaIds={streamingMediaIds} />}
        </React.Fragment>
    )
})

export const LIBRARY_CAROUSEL_SLIDE_CLASS = "basis-[200px] md:basis-[250px] mx-2 mt-8 mb-0"

function LibraryCollectionCarouselPlaceholder() {
    return (
        <div
            aria-hidden="true"
            data-library-collection-carousel-placeholder
            className={cn("flex-none", LIBRARY_CAROUSEL_SLIDE_CLASS)}
        >
            <div className="aspect-[6/8] w-full rounded-[--radius] bg-gray-900/60" />
        </div>
    )
}

/**
 * Carousel that only mounts real (heavy) cards for the slides near the viewport. The remaining slides are
 * cheap placeholders with the same width, so the number of slides (and scroll snaps) never changes.
 */
export const LibraryCollectionCarousel = React.memo(({ entries, streamingMediaIds }: {
    entries: Anime_LibraryCollectionEntry[],
    streamingMediaIds: number[],
}) => {
    const total = entries.length
    const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1920
    const [api, setApi] = React.useState<CarouselApi>()
    const [renderCount, setRenderCount] = React.useState(() => getInitialCarouselRenderCount(viewportWidth, total))
    const effectiveCount = Math.min(total, Math.max(renderCount, getInitialCarouselRenderCount(viewportWidth, total)))

    React.useEffect(() => {
        if (!api) return
        const update = () => {
            setRenderCount(prev => nextCarouselRenderCount(prev, api.slidesInView(), total))
        }
        update()
        api.on("slidesInView", update)
        api.on("reInit", update)
        return () => {
            api.off("slidesInView", update)
            api.off("reInit", update)
        }
    }, [api, total])

    return (
        <Carousel
            className={cn("w-full max-w-full !mt-0")}
            gap="xl"
            opts={{
                align: "start",
                dragFree: true,
            }}
            autoScroll={false}
            setApi={setApi}
        >
            <CarouselDotButtons className="-top-2" />
            <CarouselContent className="px-6">
                {entries.map((entry, index) => {
                    return index < effectiveCount
                        ? <LibraryCollectionEntryItem key={entry.mediaId} entry={entry} streamingMediaIds={streamingMediaIds} type="carousel" />
                        : <LibraryCollectionCarouselPlaceholder key={entry.mediaId} />
                })}
            </CarouselContent>
        </Carousel>
    )
})

export const LibraryCollectionEntryItem = React.memo(({ entry, streamingMediaIds, type }: {
    entry: Anime_LibraryCollectionEntry,
    streamingMediaIds: number[],
    type: "carousel" | "grid"
}) => {
    return (
        <MediaEntryCard
            media={entry.media!}
            listData={entry.listData}
            libraryData={entry.libraryData}
            nakamaLibraryData={entry.nakamaLibraryData}
            showListDataButton
            withAudienceScore={false}
            type="anime"
            containerClassName={type === "carousel" ? LIBRARY_CAROUSEL_SLIDE_CLASS : undefined}
            showLibraryBadge={!!streamingMediaIds?.length && !streamingMediaIds.includes(entry.mediaId) && entry.listData?.status === "CURRENT"}
        />
    )
})
