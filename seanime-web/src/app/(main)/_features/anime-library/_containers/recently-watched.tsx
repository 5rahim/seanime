import { Anime_LibraryCollectionList } from "@/api/generated/types"
import { useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import { __anilist_userAnimeListDataAtom, __anilist_userAnimeMediaAtom } from "@/app/(main)/_atoms/anilist.atoms"
import {
    buildRecentlyWatchedEntries,
    RecentlyWatchedFilter,
} from "@/app/(main)/_features/anime-library/_lib/recently-watched"
import { MediaCardLazyGrid } from "@/app/(main)/_features/media/_components/media-card-grid"
import { MediaEntryCard } from "@/app/(main)/_features/media/_components/media-entry-card"
import { useServerStatus } from "@/app/(main)/_hooks/use-server-status"
import { PageWrapper } from "@/components/shared/page-wrapper"
import { Carousel, CarouselContent, CarouselDotButtons } from "@/components/ui/carousel"
import { cn } from "@/components/ui/core/styling"
import { useAtomValue } from "jotai/react"
import React from "react"

export function RecentlyWatched({
    libraryCollectionList,
    streamingMediaIds,
    type = "carousel",
    filter = "unfinished",
    maxItems = 20,
}: {
    libraryCollectionList: Anime_LibraryCollectionList[]
    streamingMediaIds: number[]
    type?: "carousel" | "grid"
    filter?: RecentlyWatchedFilter
    maxItems?: number
}) {
    const serverStatus = useServerStatus()
    const { data: watchHistory } = useGetContinuityWatchHistory()
    const allUserMedia = useAtomValue(__anilist_userAnimeMediaAtom)
    const userAnimeListData = useAtomValue(__anilist_userAnimeListDataAtom)

    const entries = React.useMemo(() => {
        return buildRecentlyWatchedEntries({
            watchHistory,
            libraryCollectionList,
            allUserMedia,
            userAnimeListData,
            filter,
            maxItems,
            enableAdultContent: !!serverStatus?.settings?.anilist?.enableAdultContent,
        })
    }, [
        watchHistory,
        libraryCollectionList,
        allUserMedia,
        userAnimeListData,
        filter,
        maxItems,
        serverStatus?.settings?.anilist?.enableAdultContent,
    ])

    if (!entries.length) return null

    return (
        <PageWrapper className="px-4 space-y-4 relative z-[4]" data-recently-watched-container>
            <div className="flex gap-3 items-center" data-recently-watched-header>
                <h2 className="p-0 m-0">Recently Watched</h2>
            </div>

            {type === "grid" && (
                <MediaCardLazyGrid itemCount={entries.length} data-recently-watched-grid>
                    {entries.map(entry => (
                        <MediaEntryCard
                            key={entry.mediaId}
                            media={entry.media}
                            listData={entry.listData}
                            libraryData={entry.libraryData}
                            nakamaLibraryData={entry.nakamaLibraryData}
                            showListDataButton
                            withAudienceScore={false}
                            type="anime"
                            showLibraryBadge={!!streamingMediaIds?.length && !streamingMediaIds.includes(entry.mediaId) && entry.listData?.status === "CURRENT"}
                        />
                    ))}
                </MediaCardLazyGrid>
            )}

            {type === "carousel" && (
                <Carousel
                    className={cn("w-full max-w-full !mt-0")}
                    gap="xl"
                    opts={{
                        align: "start",
                        dragFree: true,
                    }}
                    autoScroll={false}
                >
                    <CarouselDotButtons className="-top-2" />
                    <CarouselContent className="px-6">
                        {entries.map(entry => (
                            <MediaEntryCard
                                key={entry.mediaId}
                                media={entry.media}
                                listData={entry.listData}
                                libraryData={entry.libraryData}
                                nakamaLibraryData={entry.nakamaLibraryData}
                                showListDataButton
                                withAudienceScore={false}
                                type="anime"
                                containerClassName="basis-[200px] md:basis-[250px] mx-2 mt-8 mb-0"
                                showLibraryBadge={!!streamingMediaIds?.length && !streamingMediaIds.includes(entry.mediaId) && entry.listData?.status === "CURRENT"}
                            />
                        ))}
                    </CarouselContent>
                </Carousel>
            )}
        </PageWrapper>
    )
}
