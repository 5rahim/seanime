import { Anime_Entry, Anime_Episode } from "@/api/generated/types"
import { useGetAnimeEpisodeCollection } from "@/api/hooks/anime.hooks"
import { useGetAnimeEntry } from "@/api/hooks/anime_entries.hooks"
import { EpisodeGridItem } from "@/app/(main)/_features/anime/_components/episode-grid-item"
import { useAutoPlaySelectedTorrent, useTorrentstreamAutoplay } from "@/app/(main)/_features/autoplay/autoplay"
import { getBatchSelectionParams } from "@/app/(main)/_features/autoplay/batches.ts"
import { useNakamaWatchParty } from "@/app/(main)/_features/nakama/nakama-manager"
import { usePlaylistManager } from "@/app/(main)/_features/playlists/_containers/global-playlist-manager"
import { VideoCoreNextButton, VideoCorePreviousButton } from "@/app/(main)/_features/video-core/video-core-control-bar"
import { VideoCore_PlaybackType, VideoCoreLifecycleState } from "@/app/(main)/_features/video-core/video-core.atoms"
import { useHandleStartDebridStream } from "@/app/(main)/entry/_containers/debrid-stream/_lib/handle-debrid-stream"
import {
    __debridStream_autoSelectFileAtom,
    __debridStream_currentSessionAutoSelectAtom,
} from "@/app/(main)/entry/_containers/debrid-stream/debrid-stream-page"
import { useTorrentSearchSelectedStreamEpisode } from "@/app/(main)/entry/_containers/torrent-search/_lib/handle-torrent-selection"
import {
    __torrentSearch_selectionAtom,
    __torrentSearch_selectionEpisodeAtom,
    TorrentSearchDrawer,
} from "@/app/(main)/entry/_containers/torrent-search/torrent-search-drawer"
import { useHandleStartTorrentStream } from "@/app/(main)/entry/_containers/torrent-stream/_lib/handle-torrent-stream"
import {
    __torrentStream_autoSelectFileAtom,
    __torrentStream_currentSessionAutoSelectAtom,
} from "@/app/(main)/entry/_containers/torrent-stream/torrent-stream-page"
import { useHandlePlayMedia } from "@/app/(main)/entry/_lib/handle-play-media"
import { HoverCard } from "@/components/ui/hover-card"
import { logger } from "@/lib/helpers/debug"
import { atom, useAtomValue } from "jotai"
import { useAtom, useSetAtom } from "jotai/react"
import React from "react"
import { useUpdateEffect } from "react-use"
import { toast } from "sonner"

export type VideoCorePlaylistState = {
    type: VideoCore_PlaybackType
    episodes: Anime_Episode[]
    previousEpisode: Anime_Episode | null
    nextEpisode: Anime_Episode | null
    currentEpisode: Anime_Episode
    animeEntry: Anime_Entry | null
    onPlayEpisode?: VideoCorePlaylistPlayEpisodeFunction
}

type VideoCorePlaylistPlayEpisodeFunction = (which: "previous" | "next") => void

const log = logger("VIDEO CORE PLAYLIST")

export const vc_playlistState = atom<VideoCorePlaylistState | null>(null)

// call once, maintains playlist state
export function useVideoCorePlaylistSetup(providedState: VideoCoreLifecycleState,
    onPlayEpisode: VideoCorePlaylistPlayEpisodeFunction | undefined = undefined,
) {
    const [playlistState, setPlaylistState] = useAtom(vc_playlistState)

    const state = providedState

    const playbackInfo = state?.playbackInfo
    const playbackType = state?.playbackInfo?.playbackType
    const mediaId = state?.playbackInfo?.media?.id

    const currProgressNumber = playbackInfo?.episode?.progressNumber || 0

    // Fetch anime entry and episode collection
    // episode collection will be used for non-localfile streams
    const { data: animeEntry } = useGetAnimeEntry(mediaId)
    const { data: episodeCollection, isLoading, refetch } = useGetAnimeEpisodeCollection(mediaId)

    useUpdateEffect(() => {
        if (mediaId) {
            refetch()
        }
    }, [playbackInfo?.streamUrl, mediaId])

    // Get the episodes depending on the stream type
    const episodes = React.useMemo(() => {
        if (!episodeCollection) return []

        if (playbackType === "localfile" || playbackType === "nakama") {
            return animeEntry?.episodes?.filter(ep => ep.type === "main") ?? []
        }
        if (state.playbackInfo?.playlistExternalEpisodeNumbers) {
            return episodeCollection?.episodes?.filter(ep => state.playbackInfo?.playlistExternalEpisodeNumbers?.includes(ep.episodeNumber)) ?? []
        }

        return episodeCollection?.episodes ?? []
    }, [animeEntry?.episodes, episodeCollection?.episodes, currProgressNumber, playbackType, state.playbackInfo?.playlistExternalEpisodeNumbers])

    const currentEpisode = episodes.find?.(ep => ep.progressNumber === currProgressNumber) ?? null
    const previousEpisode = episodes.find?.(ep => ep.progressNumber === currProgressNumber - 1) ?? null
    const nextEpisode = episodes.find?.(ep => ep.progressNumber === currProgressNumber + 1) ?? null

    React.useEffect(() => {
        if (!playbackInfo || !playbackInfo.streamUrl || !currentEpisode || !episodes.length || !animeEntry) {
            log.info("No playback info or episodes found, clearing playlist state")
            setPlaylistState(null)
            return
        }

        log.info("Updating playlist state", {
            playbackType,
            episodeCount: episodes.length,
            currentEpisode: currentEpisode.episodeNumber,
            nextEpisode: nextEpisode?.episodeNumber,
            previousEpisode: previousEpisode?.episodeNumber,
        })
        setPlaylistState({
            type: playbackType!,
            episodes: episodes ?? [],
            currentEpisode,
            previousEpisode,
            nextEpisode,
            animeEntry,
            onPlayEpisode,
        })
    }, [animeEntry, playbackInfo?.id, currentEpisode, previousEpisode, nextEpisode, onPlayEpisode])
}

export function useVideoCorePlaylist() {
    const playlistState = useAtomValue(vc_playlistState)
    const playbackType = playlistState?.type
    const animeEntry = playlistState?.animeEntry

    const { isPeer: isWatchPartyPeer } = useNakamaWatchParty()

    const setTorrentSearch = useSetAtom(__torrentSearch_selectionAtom)
    const setTorrentSearchEpisode = useSetAtom(__torrentSearch_selectionEpisodeAtom)
    const { setTorrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()
    const {
        handleStreamSelection: handleTorrentstreamSelection,
        handleAutoSelectStream: handleTorrentstreamAutoSelect,
    } = useHandleStartTorrentStream()
    const { handleStreamSelection: handleDebridstreamSelection, handleAutoSelectStream: handleDebridstreamAutoSelect } = useHandleStartDebridStream()
    const { playMediaFile } = useHandlePlayMedia()

    // If user is auto-selecting the torrent
    const [torrentStream_currentSessionAutoSelect] = useAtom(__torrentStream_currentSessionAutoSelectAtom)
    const [debridStream_currentSessionAutoSelect] = useAtom(__debridStream_currentSessionAutoSelectAtom)
    // If user is auto-selecting the file
    const [torrentStream_autoSelectFile] = useAtom(__torrentStream_autoSelectFileAtom)
    const [debridStream_autoSelectFile] = useAtom(__debridStream_autoSelectFileAtom)

    // The torrent to continue playing from
    const { autoPlayTorrent, setAutoPlayTorrent } = useAutoPlaySelectedTorrent()
    const { setTorrentstreamAutoplayInfo } = useTorrentstreamAutoplay()

    // Global playlist
    const {
        nextPlaylistEpisode: globalPlaylistNextEpisode,
        prevPlaylistEpisode: globalPlaylistPreviousEpisode,
        currentPlaylist: globalCurrentPlaylist,
        playEpisode: playGlobalPlaylistEpisode,
    } = usePlaylistManager()

    function updateTorrentstreamAutoplayInfo(episode: Anime_Episode) {
        if (!playlistState?.animeEntry) return

        const nextEpisode = playlistState.episodes.find(e => e.episodeNumber === episode.episodeNumber + 1)
        if (nextEpisode?.aniDBEpisode) {
            setTorrentstreamAutoplayInfo({
                allEpisodes: playlistState.episodes,
                entry: playlistState.animeEntry,
                episodeNumber: nextEpisode.episodeNumber,
                aniDBEpisode: nextEpisode.aniDBEpisode,
                type: "torrentstream",
            })
        } else {
            setTorrentstreamAutoplayInfo(null)
        }
    }

    function startStream(episode: Anime_Episode) {
        if (!playlistState?.animeEntry || !episode.aniDBEpisode) return
        log.info("Stream requested for ", episode.episodeNumber)

        // Prefer continuing from the active batch torrent for this series before falling back to auto-select search.
        if (autoPlayTorrent?.torrent?.isBatch && autoPlayTorrent.entry?.mediaId === playlistState.animeEntry.mediaId) {
            log.info("Previous torrent selected for auto play", autoPlayTorrent)
            const batchParams = getBatchSelectionParams(
                autoPlayTorrent.batchFiles,
                episode.episodeNumber,
                episode.aniDBEpisode,
            )
            if (playbackType === "torrent") {
                handleTorrentstreamSelection({
                    mediaId: playlistState.animeEntry.mediaId,
                    episodeNumber: episode.episodeNumber,
                    aniDBEpisode: episode.aniDBEpisode,
                    torrent: autoPlayTorrent.torrent,
                    chosenFileIndex: batchParams.fileIndex,
                    batchEpisodeFiles: batchParams.batchEpisodeFiles,
                })
                if (batchParams.batchEpisodeFiles) {
                    setAutoPlayTorrent(autoPlayTorrent.torrent, playlistState.animeEntry, batchParams.batchEpisodeFiles)
                }
                updateTorrentstreamAutoplayInfo(episode)
                return
            } else if (playbackType === "debrid") {
                let fileIndex: number | undefined = undefined
                if (autoPlayTorrent?.batchFiles) {
                    const file = autoPlayTorrent.batchFiles.files?.find(n => n.index === autoPlayTorrent.batchFiles!.current + 1)
                    if (file) {
                        fileIndex = file.index
                    }
                }
                handleDebridstreamSelection({
                    mediaId: playlistState.animeEntry.mediaId,
                    episodeNumber: episode.episodeNumber,
                    aniDBEpisode: episode.aniDBEpisode,
                    torrent: autoPlayTorrent.torrent,
                    chosenFileId: fileIndex !== undefined ? String(fileIndex) : "",
                    batchEpisodeFiles: (autoPlayTorrent?.batchFiles && fileIndex !== undefined) ? {
                        ...autoPlayTorrent.batchFiles,
                        current: fileIndex,
                        currentEpisodeNumber: episode.episodeNumber,
                        currentAniDBEpisode: episode.aniDBEpisode,
                    } : undefined,
                })
                return
            }
        }

        if (playbackType === "torrent" || playbackType === "debrid") {
            log.info("Auto selecting torrent for ", episode.episodeNumber)
            if (playbackType === "torrent" && torrentStream_currentSessionAutoSelect) {
                handleTorrentstreamAutoSelect({
                    mediaId: playlistState.animeEntry.mediaId,
                    episodeNumber: episode.episodeNumber,
                    aniDBEpisode: episode.aniDBEpisode,
                })
                updateTorrentstreamAutoplayInfo(episode)
                return
            } else if (playbackType === "debrid" && debridStream_currentSessionAutoSelect) {

                handleDebridstreamAutoSelect({
                    mediaId: playlistState.animeEntry.mediaId,
                    episodeNumber: episode.episodeNumber,
                    aniDBEpisode: episode.aniDBEpisode,
                })
                return
            }
        }

        {
            setTorrentSearchEpisode(episode.episodeNumber)
            setTorrentSearchStreamEpisode(episode)
            log.info("Torrent search for ", episode.episodeNumber)
            React.startTransition(() => {
                if (playbackType === "torrent") {
                    setTorrentSearch(torrentStream_autoSelectFile ? "torrentstream-select" : "torrentstream-select-file")
                } else if (playbackType === "debrid") {
                    setTorrentSearch(debridStream_autoSelectFile ? "debridstream-select" : "debridstream-select-file")
                }
            })
        }
    }

    const playEpisode = (which: "previous" | "next" | string) => {
        if (isWatchPartyPeer) return

        if (!playlistState) {
            toast.error("Unexpected error: No playlist state")
            return
        }
        if (!animeEntry) {
            toast.error("Unexpected error: No entry")
            return
        }

        log.info("Requesting episode", which)

        // If global playlist is active, use it instead
        if (globalCurrentPlaylist) {
            log.info("Playing global playlist episode", which)
            switch (which) {
                case "previous":
                    if (globalPlaylistPreviousEpisode) {
                        playGlobalPlaylistEpisode("previous", true)
                    }
                    break
                case "next":
                    if (globalPlaylistNextEpisode) {
                        playGlobalPlaylistEpisode("next", true)
                    }
                    break
            }

            return
        }

        let episode: Anime_Episode | null = null
        switch (which) {
            case "previous":
                if (playlistState?.previousEpisode) {
                    episode = playlistState.previousEpisode
                }
                break
            case "next":
                if (playlistState?.nextEpisode) {
                    episode = playlistState.nextEpisode
                }
                break
            default:
                episode = playlistState?.episodes?.find(n => n.aniDBEpisode === which) ?? null
        }

        if (!episode) {
            log.info("Episode not found for", which)
            return
        }

        log.info("Playing episode", episode)

        switch (playbackType) {
            case "localfile":
            case "nakama":
                if (!episode?.localFile?.path) {
                    toast.error("Local file not found")
                    return
                }
                playMediaFile({
                    path: episode?.localFile?.path,
                    episode: episode,
                    mediaId: animeEntry?.mediaId,
                })
                break
            case "torrent":
            case "debrid":
                startStream(episode)
                break
            default:
                playlistState.onPlayEpisode?.(which as "previous" | "next")
                if (!playlistState.onPlayEpisode) {
                    log.error("No onPlayEpisode function found for playback type", playbackType)
                }
        }
    }

    return {
        playlistState,
        animeEntry: playlistState?.animeEntry,
        isGlobalPlaylistActive: !!globalCurrentPlaylist,
        hasPreviousEpisode: !!playlistState?.previousEpisode && !isWatchPartyPeer,
        hasNextEpisode: !!playlistState?.nextEpisode && !isWatchPartyPeer,
        playEpisode,
    }
}

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

function PlaylistEpisodeHoverCard({ episode, children }: { episode?: Anime_Episode, children: React.ReactNode }) {
    return (
        <HoverCard
            data-vc-element="playlist-episode-hover-card"
            className="max-w-xl w-fit py-2 px-4 ml-4"
            sideOffset={38}
            closeDelay={200}
            trigger={<span>
                {children}
            </span>}
        >
            <EpisodeGridItem
                key={JSON.stringify(episode)}
                media={episode?.baseAnime as any}
                title={episode?.displayTitle || episode?.baseAnime?.title?.userPreferred || ""}
                image={episode?.episodeMetadata?.image || episode?.baseAnime?.coverImage?.large}
                episodeTitle={episode?.episodeTitle}
                fileName={episode?.localFile?.parsedInfo?.original}
                description={episode?.episodeMetadata?.summary || episode?.episodeMetadata?.overview}
                isFiller={episode?.episodeMetadata?.isFiller}
                length={episode?.episodeMetadata?.length}
                className="flex-none w-full"
                episodeNumber={episode?.episodeNumber}
                progressNumber={episode?.progressNumber}
            />
        </HoverCard>
    )
}

export function VideoCorePlaylistControl() {
    const { animeEntry, hasNextEpisode, hasPreviousEpisode, playEpisode } = useVideoCorePlaylist()

    // Global playlist
    const { nextPlaylistEpisode, prevPlaylistEpisode, currentPlaylist, playEpisode: playPlaylistEpisode } = usePlaylistManager()

    if (currentPlaylist) {
        return <>
            {!!prevPlaylistEpisode && <PlaylistEpisodeHoverCard episode={prevPlaylistEpisode?.episode}>
                <VideoCorePreviousButton
                    onClick={() => {
                        playPlaylistEpisode("previous", true)
                    }}
                />
            </PlaylistEpisodeHoverCard>}
            {!!nextPlaylistEpisode && <PlaylistEpisodeHoverCard episode={nextPlaylistEpisode?.episode}>
                <VideoCoreNextButton
                    onClick={() => {
                        playPlaylistEpisode("next", true)
                    }}
                />
            </PlaylistEpisodeHoverCard>}
        </>
    }

    return (
        <>
            {hasPreviousEpisode && <VideoCorePreviousButton
                onClick={() => {
                    playEpisode("previous")
                }}
            />}
            {hasNextEpisode && <VideoCoreNextButton
                onClick={() => {
                    playEpisode("next")
                }}
            />}
            {animeEntry && <TorrentSearchDrawer entry={animeEntry as Anime_Entry} />}
        </>
    )
}
