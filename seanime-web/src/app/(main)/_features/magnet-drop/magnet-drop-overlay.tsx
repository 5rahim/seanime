import { buildSeaQuery } from "@/api/client/requests"
import type { Torrentstream_FilePreview } from "@/api/generated/types"
import {
    ElectronPlaybackMethod,
    PlaybackTorrentStreaming,
    useCurrentDevicePlaybackSettings,
    useExternalPlayerLink,
} from "@/app/(main)/_atoms/playback.atoms"
import { serverAuthTokenAtom } from "@/app/(main)/_atoms/server-status.atoms"
import { useServerStatus } from "@/app/(main)/_hooks/use-server-status"
import { useTorrentSearchSelectedStreamEpisode } from "@/app/(main)/entry/_containers/torrent-search/_lib/handle-torrent-selection"
import { __torrentSearch_selectionAtom } from "@/app/(main)/entry/_containers/torrent-search/torrent-search-drawer"
import { __torrentSearch_fileSelectionTorrentAtom } from "@/app/(main)/entry/_containers/torrent-stream/torrent-stream-file-selection-modal"
import { clientIdAtom } from "@/app/websocket-provider"
import { FileTreeSelector } from "@/components/shared/file-tree-selector"
import { AppLayoutStack } from "@/components/ui/app-layout"
import { Button } from "@/components/ui/button"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Vaul, VaulContent } from "@/components/vaul"
import { __isElectronDesktop__ } from "@/types/constants"
import { useAtom, useAtomValue, useSetAtom } from "jotai/react"
import React from "react"
import { BiMagnet } from "react-icons/bi"
import { IoPlayCircle } from "react-icons/io5"
import { toast } from "sonner"
import {
    buildManualAnimeTorrentFromMagnet,
    extractMagnetFromDataTransfer,
    extractMagnetFromText,
    getMagnetDisplayName,
    hasPotentialMagnetDrag,
    SORANIME_OPEN_MAGNET_EVENT,
} from "./magnet-utils"

type MagnetFilePreviewsResponse = {
    name: string
    infoHash: string
    magnet: string
    files: Torrentstream_FilePreview[]
    singleVideoIndex?: number | null
}

const MAGNET_PREVIEWS_ENDPOINT = "/api/v1/torrentstream/magnet/previews"
const MAGNET_START_ENDPOINT = "/api/v1/torrentstream/magnet/start"
const MAGNET_CANCEL_PREVIEW_ENDPOINT = "/api/v1/torrentstream/magnet/cancel-preview"

export function MagnetDropManager() {
    const serverStatus = useServerStatus()
    const password = useAtomValue(serverAuthTokenAtom)
    const clientId = useAtomValue(clientIdAtom)
    const { torrentStreamingPlayback, electronPlaybackMethod } = useCurrentDevicePlaybackSettings()
    const { externalPlayerLink } = useExternalPlayerLink()

    const [torrentSearchSelection, setTorrentSearchSelection] = useAtom(__torrentSearch_selectionAtom)
    const setEntryFileSelectionTorrent = useSetAtom(__torrentSearch_fileSelectionTorrentAtom)
    const { torrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()

    const [isDraggingExternal, setIsDraggingExternal] = React.useState(false)
    const [activeMagnet, setActiveMagnet] = React.useState<string | null>(null)
    const [previewData, setPreviewData] = React.useState<MagnetFilePreviewsResponse | null>(null)
    const [isLoadingPreviews, setIsLoadingPreviews] = React.useState(false)
    const [isStartingStream, setIsStartingStream] = React.useState(false)
    const [previewError, setPreviewError] = React.useState<string | null>(null)
    const [selectedFileIdx, setSelectedFileIdx] = React.useState(-1)

    const internalDragRef = React.useRef(false)
    const dragDepthRef = React.useRef(0)
    const previewRequestIdRef = React.useRef(0)
    const likelyMatchRef = React.useRef<HTMLDivElement>(null)
    const scrollRef = React.useRef<HTMLDivElement>(null)

    const getPlaybackType = React.useCallback(() => {
        if (__isElectronDesktop__ && electronPlaybackMethod === ElectronPlaybackMethod.NativePlayer) {
            return "nativeplayer"
        }
        if (!!externalPlayerLink?.length && torrentStreamingPlayback === PlaybackTorrentStreaming.ExternalPlayerLink) {
            return "externalPlayerLink"
        }
        return "default"
    }, [electronPlaybackMethod, externalPlayerLink, torrentStreamingPlayback])

    const cancelBackendPreview = React.useCallback(() => {
        void buildSeaQuery<boolean>({
            endpoint: MAGNET_CANCEL_PREVIEW_ENDPOINT,
            method: "POST",
            password,
        }).catch(() => undefined)
    }, [password])

    const closeModal = React.useCallback((dropPreview: boolean) => {
        previewRequestIdRef.current += 1
        setActiveMagnet(null)
        setPreviewData(null)
        setIsLoadingPreviews(false)
        setIsStartingStream(false)
        setPreviewError(null)
        setSelectedFileIdx(-1)
        if (dropPreview) {
            cancelBackendPreview()
        }
    }, [cancelBackendPreview])

    const startMagnetPlayback = React.useCallback(async (magnet: string, fileIndex: number, windowTitle?: string) => {
        setIsStartingStream(true)
        try {
            await buildSeaQuery<boolean>({
                endpoint: MAGNET_START_ENDPOINT,
                method: "POST",
                data: {
                    magnet,
                    fileIndex,
                    windowTitle: windowTitle || getMagnetDisplayName(magnet),
                    playbackType: getPlaybackType(),
                    clientId: clientId || "",
                },
                password,
            })
            closeModal(false)
        } catch (err) {
            const msg = err instanceof Error ? err.message : "Failed to start magnet stream."
            toast.error(msg)
            setIsStartingStream(false)
        }
    }, [clientId, closeModal, getPlaybackType, password])

    const openMagnet = React.useCallback(async (rawMagnet: string) => {
        const magnet = extractMagnetFromText(rawMagnet)
        if (!magnet) {
            toast.error("That doesn't look like a valid magnet link.")
            return
        }

        if (!serverStatus?.torrentstreamSettings?.enabled) {
            toast.error("Enable Torrent Streaming in Settings to stream magnet links.")
            return
        }

        // If the user already has "Select a torrent to stream" open for an anime entry,
        // route directly into that entry's file selector for full AniList episode tracking.
        if (
            (torrentSearchSelection === "torrentstream-select" || torrentSearchSelection === "torrentstream-select-file") &&
            !!torrentSearchStreamEpisode?.aniDBEpisode
        ) {
            if (torrentSearchSelection !== "torrentstream-select-file") {
                setTorrentSearchSelection("torrentstream-select-file")
            }
            setEntryFileSelectionTorrent(buildManualAnimeTorrentFromMagnet(magnet))
            return
        }

        const requestId = ++previewRequestIdRef.current
        setActiveMagnet(magnet)
        setPreviewData(null)
        setPreviewError(null)
        setSelectedFileIdx(-1)
        setIsLoadingPreviews(true)
        setIsStartingStream(false)

        try {
            const res = await buildSeaQuery<MagnetFilePreviewsResponse>({
                endpoint: MAGNET_PREVIEWS_ENDPOINT,
                method: "POST",
                data: { magnet },
                password,
            })

            if (requestId !== previewRequestIdRef.current) return

            if (!res || !res.files?.length) {
                setPreviewError("No files found in this magnet torrent.")
                setIsLoadingPreviews(false)
                return
            }

            setPreviewData(res)
            setIsLoadingPreviews(false)

            // Single playable video file: launch playback immediately like Stremio.
            if (typeof res.singleVideoIndex === "number" && res.singleVideoIndex >= 0) {
                await startMagnetPlayback(res.magnet || magnet, res.singleVideoIndex, res.name)
                return
            }

            // Otherwise pre-select the first likely/playable file or index 0.
            const likely = res.files.find(f => f.isLikely)
            setSelectedFileIdx(likely ? likely.index : res.files[0].index)
        } catch (err) {
            if (requestId !== previewRequestIdRef.current) return
            const msg = err instanceof Error ? err.message : "Failed to fetch torrent metadata."
            setPreviewError(msg)
            setIsLoadingPreviews(false)
        }
    }, [
        password,
        serverStatus?.torrentstreamSettings?.enabled,
        setEntryFileSelectionTorrent,
        setTorrentSearchSelection,
        startMagnetPlayback,
        torrentSearchSelection,
        torrentSearchStreamEpisode?.aniDBEpisode,
    ])

    // Expose event + window bridge so plugins (like Paste Magnet) trigger the exact same native UI.
    React.useEffect(() => {
        const onCustomOpen = (event: Event) => {
            const detail = (event as CustomEvent<{ magnet?: string }>).detail
            if (detail?.magnet) {
                void openMagnet(detail.magnet)
            }
        }
        window.addEventListener(SORANIME_OPEN_MAGNET_EVENT, onCustomOpen)
        ;(window as any).__soranimeOpenMagnet = (magnet: string) => void openMagnet(magnet)

        return () => {
            window.removeEventListener(SORANIME_OPEN_MAGNET_EVENT, onCustomOpen)
            if ((window as any).__soranimeOpenMagnet) {
                delete (window as any).__soranimeOpenMagnet
            }
        }
    }, [openMagnet])

    // Global external drag-and-drop listeners for dropping magnet links anywhere in Soranime.
    React.useEffect(() => {
        const onDragStart = () => {
            internalDragRef.current = true
        }
        const onDragEnd = () => {
            internalDragRef.current = false
            dragDepthRef.current = 0
            setIsDraggingExternal(false)
        }
        const onDragEnter = (e: DragEvent) => {
            if (internalDragRef.current || !hasPotentialMagnetDrag(e.dataTransfer)) return
            dragDepthRef.current += 1
            setIsDraggingExternal(true)
        }
        const onDragOver = (e: DragEvent) => {
            if (internalDragRef.current || !hasPotentialMagnetDrag(e.dataTransfer)) return
            e.preventDefault()
            if (e.dataTransfer) {
                e.dataTransfer.dropEffect = "copy"
            }
        }
        const onDragLeave = (e: DragEvent) => {
            if (internalDragRef.current) return
            dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
            if (dragDepthRef.current === 0 || e.relatedTarget === null) {
                dragDepthRef.current = 0
                setIsDraggingExternal(false)
            }
        }
        const onDrop = (e: DragEvent) => {
            const wasInternal = internalDragRef.current
            internalDragRef.current = false
            dragDepthRef.current = 0
            setIsDraggingExternal(false)

            if (wasInternal) return
            const magnet = extractMagnetFromDataTransfer(e.dataTransfer)
            if (!magnet) return

            e.preventDefault()
            e.stopPropagation()
            void openMagnet(magnet)
        }

        window.addEventListener("dragstart", onDragStart, true)
        window.addEventListener("dragend", onDragEnd, true)
        window.addEventListener("dragenter", onDragEnter)
        window.addEventListener("dragover", onDragOver)
        window.addEventListener("dragleave", onDragLeave)
        window.addEventListener("drop", onDrop)

        return () => {
            window.removeEventListener("dragstart", onDragStart, true)
            window.removeEventListener("dragend", onDragEnd, true)
            window.removeEventListener("dragenter", onDragEnter)
            window.removeEventListener("dragover", onDragOver)
            window.removeEventListener("dragleave", onDragLeave)
            window.removeEventListener("drop", onDrop)
        }
    }, [openMagnet])

    const handleFileSelect = React.useCallback((value: string | number) => {
        setSelectedFileIdx(Number(value))
    }, [])

    const getFileValue = React.useCallback((filePreview: any) => filePreview.index, [])

    const hasLikelyMatch = previewData?.files?.some(f => f.isLikely) ?? false
    const hasOneLikelyMatch = (previewData?.files?.filter(f => f.isLikely).length ?? 0) === 1

    return (
        <>
            {isDraggingExternal && (
                <div
                    data-magnet-drop-overlay
                    className="fixed inset-0 z-[200] pointer-events-none flex items-center justify-center bg-black/75 backdrop-blur-sm transition-opacity"
                >
                    <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-brand-400 bg-gray-950/90 px-10 py-8 text-center shadow-2xl">
                        <BiMagnet className="text-5xl text-brand-300" />
                        <p className="text-xl font-semibold text-white">Drop magnet link to stream</p>
                        <p className="text-sm text-[--muted]">
                            Single-file torrents play immediately; batches open the file selector.
                        </p>
                    </div>
                </div>
            )}

            <Vaul
                open={!!activeMagnet}
                onOpenChange={open => {
                    if (!open) {
                        closeModal(true)
                    }
                }}
            >
                <VaulContent className="max-w-5xl mx-auto">
                    <AppLayoutStack className="mt-4 p-3 lg:p-6">
                        <div className="flex items-center gap-2 text-sm text-[--muted] px-1">
                            <BiMagnet className="text-lg text-brand-300 shrink-0" />
                            <span className="truncate font-medium text-white">
                                {previewData?.name || (activeMagnet ? getMagnetDisplayName(activeMagnet) : "Magnet stream")}
                            </span>
                        </div>

                        {(isLoadingPreviews || isStartingStream) ? (
                            <div className="py-10 flex flex-col items-center gap-4">
                                <LoadingSpinner
                                    title={isStartingStream ? "Launching stream..." : "Fetching torrent info..."}
                                />
                                <Button
                                    size="sm"
                                    intent="gray-outline"
                                    onClick={() => closeModal(true)}
                                >
                                    Cancel
                                </Button>
                            </div>
                        ) : previewError ? (
                            <div className="py-8 flex flex-col items-center gap-3 text-center">
                                <p className="text-sm text-red-400">{previewError}</p>
                                <div className="flex gap-2">
                                    <Button
                                        size="sm"
                                        intent="gray-outline"
                                        onClick={() => activeMagnet && void openMagnet(activeMagnet)}
                                    >
                                        Retry
                                    </Button>
                                    <Button
                                        size="sm"
                                        intent="gray-subtle"
                                        onClick={() => closeModal(true)}
                                    >
                                        Close
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            <AppLayoutStack className="pb-0">
                                <ScrollArea
                                    viewportRef={scrollRef}
                                    className="h-[75dvh] lg:h-[60dvh] overflow-y-auto p-4 border rounded-[--radius-md]"
                                >
                                    <FileTreeSelector
                                        filePreviews={previewData?.files || []}
                                        selectedValue={selectedFileIdx}
                                        onFileSelect={handleFileSelect}
                                        getFileValue={getFileValue}
                                        hasLikelyMatch={hasLikelyMatch}
                                        hasOneLikelyMatch={hasOneLikelyMatch}
                                        likelyMatchRef={likelyMatchRef}
                                    />
                                </ScrollArea>

                                <Button
                                    intent="primary"
                                    className="w-full"
                                    rightIcon={<IoPlayCircle className="text-xl" />}
                                    disabled={selectedFileIdx === -1 || isStartingStream || !activeMagnet}
                                    onClick={() => {
                                        if (activeMagnet && selectedFileIdx !== -1) {
                                            void startMagnetPlayback(previewData?.magnet || activeMagnet, selectedFileIdx, previewData?.name)
                                        }
                                    }}
                                >
                                    Stream
                                </Button>
                            </AppLayoutStack>
                        )}
                    </AppLayoutStack>
                </VaulContent>
            </Vaul>
        </>
    )
}
