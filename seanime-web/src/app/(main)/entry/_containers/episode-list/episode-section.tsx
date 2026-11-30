import { AL_AnimeDetailsById_Media, Anime_Entry, Anime_Episode } from "@/api/generated/types"
import { getEpisodeMinutesRemaining, getEpisodePercentageComplete, useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import { EpisodeCard } from "@/app/(main)/_features/anime/_components/episode-card"

import { useSeaCommandInject } from "@/app/(main)/_features/sea-command/use-inject"
import { useServerStatus } from "@/app/(main)/_hooks/use-server-status"
import { EpisodeDisplayModeSelect, useEpisodeDisplayMode } from "@/app/(main)/entry/_components/episode-display-mode-select"
import { EpisodeListGrid, EpisodeListPaginatedGrid } from "@/app/(main)/entry/_components/episode-list-grid"
import { useAnimeEntryPageView } from "@/app/(main)/entry/_containers/anime-entry-page"
import { EpisodeItem } from "@/app/(main)/entry/_containers/episode-list/episode-item"
import { UndownloadedEpisodeList } from "@/app/(main)/entry/_containers/episode-list/undownloaded-episode-list"
import { useHandleEpisodeSection } from "@/app/(main)/entry/_lib/handle-episode-section"
import { useForcePlaybackMethod, useHandlePlayMedia } from "@/app/(main)/entry/_lib/handle-play-media"
import { episodeCardCarouselItemClass } from "@/components/shared/classnames"
import { Alert } from "@/components/ui/alert"
import { AppLayoutStack } from "@/components/ui/app-layout"
import { Carousel, CarouselContent, CarouselDotButtons, CarouselItem } from "@/components/ui/carousel"
import { ContextMenuItem } from "@/components/ui/context-menu"
import { getDisplayedEpisodes, isEpisodeWatched } from "@/lib/episode-display-mode"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import React from "react"
import { IoLibrarySharp } from "react-icons/io5"
import { LuTvMinimalPlay } from "react-icons/lu"

type EpisodeSectionProps = {
    entry: Anime_Entry
    details: AL_AnimeDetailsById_Media | undefined
    bottomSection: React.ReactNode
    hideCarousel?: boolean
    maxCol?: number
}

export function EpisodeSection({ entry, details, bottomSection, hideCarousel, maxCol = 4 }: EpisodeSectionProps) {
    const ts = useThemeSettings()
    const serverStatus = useServerStatus()
    const { currentView } = useAnimeEntryPageView()

    const {
        media,
        hasInvalidEpisodes,
        episodesToWatch,
        mainEpisodes,
        specialEpisodes,
        ncEpisodes,
    } = useHandleEpisodeSection({ entry })

    const displayMode = useEpisodeDisplayMode(entry.mediaId)
    const watchedProgress = entry.listData?.progress
    const visibleEpisodes = React.useMemo(
        () => getDisplayedEpisodes(mainEpisodes, displayMode.mode, watchedProgress),
        [mainEpisodes, displayMode.mode, watchedProgress],
    )
    const displayModeSelect = <EpisodeDisplayModeSelect {...displayMode} />

    const { playMediaFile, isUsingNativePlayer } = useHandlePlayMedia()

    const { forcePlaybackMethodFn } = useForcePlaybackMethod()

    const { data: watchHistory } = useGetContinuityWatchHistory()

    const { inject, remove } = useSeaCommandInject()

    React.useEffect(() => {
        if (!media) return

        // Combine all episode types
        const allEpisodes = [
            { ...episodesToWatch?.[0], type: "next" as const },
            ...mainEpisodes.map(ep => ({ ...ep, type: "main" as const })),
            ...specialEpisodes.map(ep => ({ ...ep, type: "special" as const })),
            ...ncEpisodes.map(ep => ({ ...ep, type: "other" as const })),
        ]

        inject("library-episodes", {
            items: allEpisodes.filter(n => !!n.episodeTitle).map(episode => ({
                data: episode,
                id: `${episode.type}-${episode.localFile?.path || ""}-${episode.episodeNumber}`,
                value: `${episode.episodeNumber}`,
                heading: episode.type === "next" ? "Next Episode" :
                    episode.type === "special" ? "Specials" :
                        episode.type === "other" ? "Others" : "Episodes",
                priority: episode.type === "next" ? 2 :
                    episode.type === "main" ? 1 : 0,
                render: () => (
                    <div className="flex gap-1 items-center w-full">
                        <p className="max-w-[70%] truncate">{episode.displayTitle}</p>
                        {!!episode.episodeTitle && (
                            <p className="text-[--muted] flex-1 truncate">- {episode.episodeTitle}</p>
                        )}
                    </div>
                ),
                onSelect: () => playMediaFile({
                    path: episode.localFile?.path ?? "",
                    mediaId: entry.mediaId,
                    episode: episode as Anime_Episode,
                }),
            })),
            filter: ({ item, input }) => {
                if (!input) return true
                return item.value.toLowerCase().includes(input.toLowerCase())
            },
            shouldShow: () => currentView === "library",
            priority: 1,
        })

        return () => remove("library-episodes")
    }, [media, episodesToWatch, mainEpisodes, specialEpisodes, ncEpisodes, currentView])

    if (!media) return null

    // if (!!media && entry._isNakamaEntry && !entry.listData && !!entry.libraryData) {
    //     return <div className="space-y-10">
    //         <h4 className="text-yellow-50 flex items-center gap-2"><IoLibrarySharp /> Add this anime to your library to see its episodes</h4>
    //     </div>
    // }

    if (!!media && ((!entry.listData && !entry._isNakamaEntry) || !entry.libraryData) && !serverStatus?.isOffline) {
        return <div className="space-y-10">
            {media?.status !== "NOT_YET_RELEASED"
                ? <h4 className="text-yellow-50 flex items-center gap-2"><IoLibrarySharp /> Not in {entry._isNakamaEntry
                    ? "the Nakama's"
                    : "your"} library</h4>
                : <h5 className="text-yellow-50">Not yet released</h5>}
            <div className="overflow-y-auto pt-4 lg:pt-0 space-y-10 overflow-x-hidden">
                {!entry._isNakamaEntry && !!entry.downloadInfo?.episodesToDownload?.length && displayModeSelect}
                {!entry._isNakamaEntry && <UndownloadedEpisodeList
                    displayMode={displayMode.mode}
                    downloadInfo={entry.downloadInfo}
                    media={media}
                    watchedProgress={entry.listData?.progress}
                    maxCol={maxCol}
                />}
                {bottomSection}
            </div>
        </div>
    }

    return (
        <>
            <AppLayoutStack spacing="lg" data-episode-section-stack>

                {hasInvalidEpisodes && <Alert
                    intent="alert"
                    description="Some episodes are invalid. Update the metadata to fix this."
                />}


                {(episodesToWatch.length > 0 && !hideCarousel) && (
                    <>
                        <Carousel
                            className="w-full max-w-full"
                            gap="md"
                            opts={{
                                align: "start",
                            }}
                            data-episode-carousel
                        >
                            <CarouselDotButtons />
                            <CarouselContent>
                                {episodesToWatch.map((episode, idx) => (
                                    <CarouselItem
                                        key={episode?.localFile?.path || idx}
                                        className={episodeCardCarouselItemClass(ts.smallerEpisodeCarouselSize)}
                                    >
                                        <EpisodeCard
                                            key={episode.localFile?.path || ""}
                                            contextType="library"
                                            episode={episode}
                                            image={episode.episodeMetadata?.image || episode.baseAnime?.bannerImage || episode.baseAnime?.coverImage?.extraLarge}
                                            topTitle={episode.episodeTitle || episode?.baseAnime?.title?.userPreferred}
                                            title={episode.displayTitle}
                                            isInvalid={episode.isInvalid}
                                            progressTotal={episode.baseAnime?.episodes}
                                            watchedProgress={entry.listData?.progress}
                                            progressNumber={episode.progressNumber}
                                            episodeNumber={episode.episodeNumber}
                                            length={episode.episodeMetadata?.length}
                                            percentageComplete={getEpisodePercentageComplete(watchHistory, entry.mediaId, episode.episodeNumber)}
                                            minutesRemaining={getEpisodeMinutesRemaining(watchHistory, entry.mediaId, episode.episodeNumber)}
                                            fallbackImage={[episode.baseAnime?.bannerImage, episode.baseAnime?.coverImage?.large,
                                                episode.baseAnime?.coverImage?.extraLarge]}
                                            onClick={() => playMediaFile({
                                                path: episode.localFile?.path ?? "",
                                                mediaId: entry.mediaId,
                                                episode: episode,
                                            })}
                                            anime={{
                                                id: entry.mediaId,
                                                image: episode.baseAnime?.coverImage?.medium,
                                                title: episode?.baseAnime?.title?.userPreferred,
                                            }}
                                            additionalContextMenuItems={<>
                                                {isUsingNativePlayer && <ContextMenuItem
                                                    onClick={() => {
                                                        forcePlaybackMethodFn("playbackmanager", () => {
                                                            playMediaFile({
                                                                path: episode.localFile?.path ?? "",
                                                                mediaId: entry.mediaId,
                                                                episode: episode,
                                                            })
                                                        })
                                                    }}
                                                >
                                                    <LuTvMinimalPlay /> Play externally
                                                </ContextMenuItem>}
                                            </>}
                                        />
                                    </CarouselItem>
                                ))}
                            </CarouselContent>
                        </Carousel>
                    </>
                )}


                <div className="space-y-10" data-episode-list-stack>
                    {(mainEpisodes.length > 0 || (!serverStatus?.isOffline && !entry._isNakamaEntry &&
                        !!entry.downloadInfo?.episodesToDownload?.length)) && displayModeSelect}
                    {mainEpisodes.length > 0 && visibleEpisodes.length === 0 && (
                        <p className="text-[--muted]">No unwatched episodes in your local files.</p>
                    )}
                    <EpisodeListPaginatedGrid
                        maxCol={maxCol}
                        key={displayMode.mode}
                        length={visibleEpisodes.length}
                        renderItem={(index) => (
                            <EpisodeItem
                                key={visibleEpisodes[index].localFile?.path || ""}
                                episode={visibleEpisodes[index]}
                                media={media}
                                isWatched={isEpisodeWatched(visibleEpisodes[index], watchedProgress)}
                                watchedProgress={entry.listData?.progress}
                                onPlay={({ path, mediaId }) => playMediaFile({ path, mediaId, episode: visibleEpisodes[index] })}
                                onPlayExternally={!isUsingNativePlayer ? undefined : ({ path, mediaId }) => forcePlaybackMethodFn("playbackmanager",
                                    () => playMediaFile({
                                        path,
                                        mediaId,
                                        episode: visibleEpisodes[index],
                                    }))}
                                percentageComplete={getEpisodePercentageComplete(watchHistory, entry.mediaId, visibleEpisodes[index].episodeNumber)}
                                minutesRemaining={getEpisodeMinutesRemaining(watchHistory, entry.mediaId, visibleEpisodes[index].episodeNumber)}
                            />
                        )}
                    />

                    {!serverStatus?.isOffline && !entry._isNakamaEntry && <UndownloadedEpisodeList
                        displayMode={displayMode.mode}
                        downloadInfo={entry.downloadInfo}
                        media={media}
                        watchedProgress={entry.listData?.progress}
                        maxCol={maxCol}
                    />}

                    {specialEpisodes.length > 0 && <>
                        <h2>Specials</h2>
                        <EpisodeListGrid data-episode-list-specials maxCol={maxCol}>
                            {specialEpisodes.map(episode => (
                                <EpisodeItem
                                    key={episode.localFile?.path || ""}
                                    episode={episode}
                                    media={media}
                                    watchedProgress={entry.listData?.progress}
                                    onPlay={({ path, mediaId }) => playMediaFile({ path, mediaId, episode: episode })}
                                    onPlayExternally={!isUsingNativePlayer ? undefined : ({ path, mediaId }) => forcePlaybackMethodFn(
                                        "playbackmanager",
                                        () => playMediaFile({
                                            path,
                                            mediaId,
                                            episode: episode,
                                        }))}
                                />
                            ))}
                        </EpisodeListGrid>
                    </>}

                    {ncEpisodes.length > 0 && <>
                        <h2>Others</h2>
                        <EpisodeListGrid data-episode-list-others maxCol={maxCol}>
                            {ncEpisodes.map(episode => (
                                <EpisodeItem
                                    key={episode.localFile?.path || ""}
                                    episode={episode}
                                    media={media}
                                    watchedProgress={entry.listData?.progress}
                                    onPlay={({ path, mediaId }) => playMediaFile({ path, mediaId, episode: episode })}
                                    onPlayExternally={!isUsingNativePlayer ? undefined : ({ path, mediaId }) => forcePlaybackMethodFn(
                                        "playbackmanager",
                                        () => playMediaFile({
                                            path,
                                            mediaId,
                                            episode: episode,
                                        }))}
                                />
                            ))}
                        </EpisodeListGrid>
                    </>}

                    {bottomSection}

                </div>
            </AppLayoutStack>
        </>
    )

}
