import { Anime_Entry, Anime_Episode, Anime_EpisodeCollection } from "@/api/generated/types"
import { getEpisodeMinutesRemaining, getEpisodePercentageComplete, useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import { EpisodeCard } from "@/app/(main)/_features/anime/_components/episode-card"
import { EpisodeGridItem } from "@/app/(main)/_features/anime/_components/episode-grid-item"
import { MediaEpisodeInfoModal } from "@/app/(main)/_features/media/_components/media-episode-info-modal"
import { PluginEpisodeGridItemMenuItems } from "@/app/(main)/_features/plugin/actions/plugin-actions"
import { EpisodeDisplayModeSelect, useEpisodeDisplayMode } from "@/app/(main)/entry/_components/episode-display-mode-select"
import { EpisodeListPaginatedGrid } from "@/app/(main)/entry/_components/episode-list-grid"
import { usePlayNextVideoOnMount } from "@/app/(main)/entry/_lib/handle-play-on-mount"
import { episodeCardCarouselItemClass } from "@/components/shared/classnames"
import { IconButton } from "@/components/ui/button"
import { Carousel, CarouselContent, CarouselDotButtons, CarouselItem } from "@/components/ui/carousel"
import { ContextMenuItem } from "@/components/ui/context-menu"
import { DropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { getDisplayedEpisodes, isEpisodeWatched } from "@/lib/episode-display-mode"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import React, { useMemo } from "react"
import { BiDotsHorizontal } from "react-icons/bi"
import { LuTvMinimalPlay } from "react-icons/lu"

type TorrentStreamEpisodeSectionProps = {
    entry: Anime_Entry
    episodeCollection: Anime_EpisodeCollection | undefined
    onEpisodeClick: (episode: Anime_Episode) => void
    onPlayExternallyEpisodeClick?: (episode: Anime_Episode) => void
    onPlayNextEpisodeOnMount: (episode: Anime_Episode) => void
    bottomSection?: React.ReactNode
    contextType: "torrentstream" | "debridstream" | string // used for plugin context menu item filtering
}

export function TorrentStreamEpisodeSection(props: TorrentStreamEpisodeSectionProps) {
    const ts = useThemeSettings()

    const {
        entry,
        episodeCollection,
        onEpisodeClick,
        onPlayNextEpisodeOnMount,
        bottomSection,
        onPlayExternallyEpisodeClick,
        contextType,
        ...rest
    } = props

    const displayMode = useEpisodeDisplayMode(entry.mediaId)
    const watchedProgress = entry.listData?.progress
    const visibleEpisodes = useMemo(
        () => getDisplayedEpisodes(episodeCollection?.episodes ?? [], displayMode.mode, watchedProgress),
        [episodeCollection?.episodes, displayMode.mode, watchedProgress],
    )

    const { data: watchHistory } = useGetContinuityWatchHistory()


    /**
     * Organize episodes to watch
     */
    const episodesToWatch = useMemo(() => {
        if (!episodeCollection?.episodes) return []
        let ret = [...episodeCollection?.episodes]
        ret = ((!!entry.listData?.progress && !!entry.media?.episodes && entry.listData?.progress === entry.media?.episodes)
                ? ret?.reverse()
                : ret?.slice(entry.listData?.progress || 0)
        )?.slice(0, 30) || []
        return ret
    }, [episodeCollection?.episodes, entry.nextEpisode, entry.listData?.progress])

    /**
     * Play next episode on mount if requested
     */
    usePlayNextVideoOnMount({
        onPlay: () => {
            onPlayNextEpisodeOnMount(episodesToWatch[0])
        },
    }, !!episodesToWatch[0])

    if (!entry || !episodeCollection) return null

    return (
        <>
            <Carousel
                className="w-full max-w-full"
                gap="md"
                opts={{
                    align: "start",
                }}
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
                                contextType={contextType}
                                episode={episode}
                                image={episode.episodeMetadata?.image || episode.baseAnime?.bannerImage || episode.baseAnime?.coverImage?.extraLarge}
                                topTitle={episode.episodeTitle || episode?.baseAnime?.title?.userPreferred}
                                title={episode.displayTitle}
                                // meta={episode.episodeMetadata?.airDate ?? undefined}
                                isInvalid={episode.isInvalid}
                                progressTotal={episode.baseAnime?.episodes}
                                watchedProgress={entry.listData?.progress}
                                progressNumber={episode.progressNumber}
                                episodeNumber={episode.episodeNumber}
                                length={episode.episodeMetadata?.length}
                                percentageComplete={getEpisodePercentageComplete(watchHistory, entry.mediaId, episode.episodeNumber)}
                                minutesRemaining={getEpisodeMinutesRemaining(watchHistory, entry.mediaId, episode.episodeNumber)}
                                hasDiscrepancy={episodeCollection?.episodes?.findIndex(e => e.type === "special") !== -1}
                                fallbackImage={[episode.baseAnime?.bannerImage, episode.baseAnime?.coverImage?.large,
                                    episode.baseAnime?.coverImage?.extraLarge]}
                                onClick={() => {
                                    onEpisodeClick(episode)
                                }}
                                anime={{
                                    id: entry.mediaId,
                                    image: episode.baseAnime?.coverImage?.medium,
                                    title: episode?.baseAnime?.title?.userPreferred,
                                }}
                                additionalContextMenuItems={<>
                                    {onPlayExternallyEpisodeClick && <ContextMenuItem
                                        onClick={() => onPlayExternallyEpisodeClick(episode)}
                                    >
                                        <LuTvMinimalPlay /> Play externally
                                    </ContextMenuItem>}
                                </>}
                            />
                        </CarouselItem>
                    ))}
                </CarouselContent>
            </Carousel>

            {!!episodeCollection.episodes?.length && <EpisodeDisplayModeSelect {...displayMode} />}
            {!!episodeCollection.episodes?.length && visibleEpisodes.length === 0 && (
                <p className="text-[--muted]">No unwatched episodes.</p>
            )}
            <EpisodeListPaginatedGrid
                key={displayMode.mode}
                length={visibleEpisodes.length}
                shouldDefaultToPageWithEpisode={displayMode.mode === "normal" && watchedProgress ? watchedProgress + 1 : undefined}
                renderItem={(index) => {
                    const episode = visibleEpisodes[index]
                    return (<EpisodeGridItem
                            key={episode?.episodeNumber + (episode?.displayTitle || "")}
                            media={episode?.baseAnime as any}
                            title={episode?.displayTitle || episode?.baseAnime?.title?.userPreferred || ""}
                            image={episode?.episodeMetadata?.image || episode?.baseAnime?.coverImage?.large}
                            episodeTitle={episode?.episodeTitle}
                            onClick={() => {
                                onEpisodeClick(episode as Anime_Episode)
                            }}
                            description={episode?.episodeMetadata?.overview}
                            isFiller={episode?.episodeMetadata?.isFiller}
                            length={episode?.episodeMetadata?.length}
                            isWatched={isEpisodeWatched(episode, watchedProgress)}
                            className="flex-none w-full"
                            episodeNumber={episode?.episodeNumber}
                            watchedProgress={entry.listData?.progress}
                            progressNumber={episode?.progressNumber}
                            action={<>
                                <MediaEpisodeInfoModal
                                    title={episode?.displayTitle}
                                    image={episode?.episodeMetadata?.image}
                                    episodeTitle={episode?.episodeTitle}
                                    airDate={episode?.episodeMetadata?.airDate}
                                    length={episode?.episodeMetadata?.length}
                                    summary={episode?.episodeMetadata?.overview}
                                    isInvalid={episode?.isInvalid}
                                />

                                {!!onPlayExternallyEpisodeClick ? <DropdownMenu
                                    trigger={
                                        <IconButton
                                            icon={<BiDotsHorizontal />}
                                            intent="gray-basic"
                                            size="xs"
                                        />
                                    }
                                >

                                    {onPlayExternallyEpisodeClick && <DropdownMenuItem
                                        onClick={() => {
                                            onPlayExternallyEpisodeClick(episode as Anime_Episode)
                                        }}
                                    >
                                        <LuTvMinimalPlay />
                                        Play externally
                                    </DropdownMenuItem>}
                                    <PluginEpisodeGridItemMenuItems isDropdownMenu={false} type={contextType} episode={episode as Anime_Episode} />
                                </DropdownMenu> : (
                                    <PluginEpisodeGridItemMenuItems isDropdownMenu={true} type={contextType} episode={episode as Anime_Episode} />
                                )}

                            </>}
                        />
                    )
                }}
            />

            {bottomSection}
        </>
    )
}
