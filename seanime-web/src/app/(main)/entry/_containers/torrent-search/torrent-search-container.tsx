import { Anime_Entry, Debrid_TorrentItemInstantAvailability, HibikeTorrent_AnimeTorrent } from "@/api/generated/types"
import { useGetTorrentstreamBatchHistory } from "@/api/hooks/torrentstream.hooks"
import { EpisodeCard } from "@/app/(main)/_features/anime/_components/episode-card"
import { useAutoPlaySelectedTorrent } from "@/app/(main)/_features/autoplay/autoplay"
import { useServerStatus } from "@/app/(main)/_hooks/use-server-status"
import { useHandleStartDebridStream } from "@/app/(main)/entry/_containers/debrid-stream/_lib/handle-debrid-stream"
import { DebridStreamFileSelectionModal } from "@/app/(main)/entry/_containers/debrid-stream/debrid-stream-file-selection-modal"
import { TorrentListItem } from "@/app/(main)/entry/_containers/torrent-search/_components/torrent-preview-item"
import { TorrentPreviewList } from "@/app/(main)/entry/_containers/torrent-search/_components/torrent-preview-list"
import { TorrentTable } from "@/app/(main)/entry/_containers/torrent-search/_components/torrent-table"
import { Torrent_SearchType, useHandleTorrentSearch } from "@/app/(main)/entry/_containers/torrent-search/_lib/handle-torrent-search"
import { useTorrentSearchSelectedStreamEpisode } from "@/app/(main)/entry/_containers/torrent-search/_lib/handle-torrent-selection"
import { TorrentDownloadFileSelection } from "@/app/(main)/entry/_containers/torrent-search/torrent-download-file-selection"
import { TorrentDownloadModal } from "@/app/(main)/entry/_containers/torrent-search/torrent-download-modal"
import { __torrentSearch_selectionAtom, TorrentSelectionType } from "@/app/(main)/entry/_containers/torrent-search/torrent-search-drawer"
import { useHandleStartTorrentStream } from "@/app/(main)/entry/_containers/torrent-stream/_lib/handle-torrent-stream"
import {
    __torrentSearch_fileSelectionTorrentAtom,
    TorrentstreamFileSelectionModal,
} from "@/app/(main)/entry/_containers/torrent-stream/torrent-stream-file-selection-modal"
import {
    buildManualAnimeTorrentFromMagnet,
    extractMagnetFromDataTransfer,
} from "@/app/(main)/_features/magnet-drop/magnet-utils"
import { LuffyError } from "@/components/shared/luffy-error"
import { SeaLink } from "@/components/shared/sea-link"
import { Alert } from "@/components/ui/alert"
import { AppLayoutStack } from "@/components/ui/app-layout"
import { Button } from "@/components/ui/button"
import { Combobox } from "@/components/ui/combobox"
import { cn } from "@/components/ui/core/styling"
import { NumberInput } from "@/components/ui/number-input"
import { Select } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { TextInput } from "@/components/ui/text-input"
import { TORRENT_PROVIDER } from "@/lib/server/settings"
import { useEpisodeSpoilerState } from "@/lib/theme/anime-spoilers"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { subDays, subMonths } from "date-fns"
import { atom, useSetAtom } from "jotai"
import React, { startTransition } from "react"
import { FiSearch } from "react-icons/fi"
import { BiMagnet } from "react-icons/bi"
import { LuClock3, LuCornerLeftDown, LuFileSearch, LuLoaderCircle, LuPlus, LuSave } from "react-icons/lu"
import { toast } from "sonner"

export const __torrentSearch_selectedTorrentsAtom = atom<HibikeTorrent_AnimeTorrent[]>([])

export function TorrentSearchContainer({ type, entry }: { type: TorrentSelectionType, entry: Anime_Entry }) {
    const downloadInfo = React.useMemo(() => entry.downloadInfo, [entry.downloadInfo])
    const serverStatus = useServerStatus()

    const shouldLookForBatches = React.useMemo(() => {
        const startDate = entry.media?.startDate?.year && entry.media?.startDate?.month && entry.media?.startDate?.day
            ? new Date(entry.media.startDate.year, entry.media.startDate.month - 1, entry.media.startDate.day)
            : null
        const endedDate = entry.media?.endDate?.year ? new Date(entry.media?.endDate?.year,
            entry.media?.endDate?.month ? entry.media?.endDate?.month - 1 : 0,
            entry.media?.endDate?.day || 0) : null
        const now = new Date()

        // Full-season simultaneous drops (e.g. Netflix/ONA batch releases) release all episodes within 48h.
        const isSimultaneousDrop = Boolean(
            entry.media?.status === "FINISHED" &&
            (entry.media?.episodes ?? 0) > 1 &&
            startDate &&
            endedDate &&
            Math.abs(endedDate.getTime() - startDate.getTime()) <= 2 * 24 * 60 * 60 * 1000,
        )

        let flag = true

        if (type === "download") {
            if (!isSimultaneousDrop && endedDate && subDays(now, 6) < endedDate) {
                flag = false
            }
            return !!downloadInfo?.canBatch && !!downloadInfo?.episodesToDownload?.length && flag
        } else {
            if (!isSimultaneousDrop && endedDate && subMonths(now, 1) < endedDate) {
                flag = false
            }
            return (!!downloadInfo?.canBatch || isSimultaneousDrop) && flag
        }
    }, [downloadInfo?.canBatch, downloadInfo?.episodesToDownload?.length, type, entry.media?.startDate, entry.media?.endDate, entry.media?.status, entry.media?.episodes])

    const hasEpisodesToDownload = React.useMemo(() => !!downloadInfo?.episodesToDownload?.length, [downloadInfo?.episodesToDownload?.length])
    const [isAdult, setIsAdult] = React.useState(entry.media?.isAdult === true)

    const {
        warnings,
        hasOneWarning,
        selectedProviderExtension,
        selectedProviderExtensionId,
        setSelectedProviderExtensionId,
        providerExtensions,
        globalFilter,
        setGlobalFilter,
        debouncedGlobalFilter,
        triggerImmediateSearch,
        selectedTorrents,
        setSelectedTorrents,
        searchAcrossProviders,
        setSearchAcrossProviders,
        extraProviderIds,
        setExtraProviderIds,
        searchType,
        setSearchType,
        smartSearchBatch,
        setSmartSearchBatch,
        smartSearchEpisode,
        setSmartSearchEpisode,
        debouncedSmartSearchEpisode,
        triggerImmediateEpisode,
        smartSearchResolution,
        setSmartSearchResolution,
        smartSearchBest,
        setSmartSearchBest,
        data,
        isLoading,
        isFetching,
        soughtEpisode,
        isError,
        isAutoRetrying,
        autoRetrySeconds,
        refetch,
    } = useHandleTorrentSearch({
        isAdult: false,
        hasEpisodesToDownload,
        shouldLookForBatches,
        downloadInfo,
        entry,
        type,
    })

    React.useEffect(() => {
        setSelectedTorrents([])
    }, [])

    React.useLayoutEffect(() => {
        if (searchType === Torrent_SearchType.SMART) {
            setGlobalFilter("")
        } else if (searchType === Torrent_SearchType.SIMPLE) {
            const title = entry.media?.title?.romaji || entry.media?.title?.english || entry.media?.title?.userPreferred
            setGlobalFilter(title?.replaceAll(":", "").replaceAll("-", "") || "")
        }
    }, [searchType, entry.media?.title])

    const torrents = React.useMemo(() => {
        return [...(data?.torrents ?? [])].sort((a, b) => {
            if (a.isBestRelease && !b.isBestRelease) return -1
            if (!a.isBestRelease && b.isBestRelease) return 1
            return 0
        })
    }, [data?.torrents])

    const previews = React.useMemo(() => {
        return [...(data?.previews ?? [])].sort((a, b) => {
            if (a.torrent?.isBestRelease && !b.torrent?.isBestRelease) return -1
            if (!a.torrent?.isBestRelease && b.torrent?.isBestRelease) return 1
            return 0
        })
    }, [data?.previews])

    const debridInstantAvailability = React.useMemo(() => serverStatus?.debridSettings?.enabled ? data?.debridInstantAvailability ?? {} : {},
        [data?.debridInstantAvailability, serverStatus?.debridSettings?.enabled])

    /**
     * Select torrent
     * - Download: Select multiple torrents
     * - Select: Select only one torrent
     */
    const handleToggleTorrent = React.useCallback((t: HibikeTorrent_AnimeTorrent) => {
        if (type === "download") {
            setSelectedTorrents(prev => {
                const idx = prev.findIndex(n => n.infoHash === t.infoHash)
                if (idx !== -1) {
                    return prev.filter(n => n.infoHash !== t.infoHash)
                }
                return [...prev, t]
            })
        } else {
            setSelectedTorrents(prev => {
                const idx = prev.findIndex(n => n.infoHash === t.infoHash)
                if (idx !== -1) {
                    return []
                }
                return [t]
            })
        }
    }, [setSelectedTorrents, smartSearchBest, type])

    /**
     * Handle streams
     */

    const { torrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()
    const setFileSelectionTorrent = useSetAtom(__torrentSearch_fileSelectionTorrentAtom)
    const [magnetDropActive, setMagnetDropActive] = React.useState(false)

    const providerOptions = React.useMemo(() => [
        ...(providerExtensions?.map(ext => ({
            label: ext.name,
            value: ext.id,
        })) ?? []).sort((a, b) => a?.label?.localeCompare(b?.label) ?? 0),
        { label: "None", value: TORRENT_PROVIDER.NONE },
    ], [providerExtensions])

    const hasProviderSelected = selectedProviderExtensionId !== TORRENT_PROVIDER.NONE && selectedProviderExtensionId !== ""

    const extraProviderOptions = React.useMemo(() => [
        ...(providerExtensions?.filter(ext => ext.id !== selectedProviderExtensionId).map(ext => ({
            label: ext.name,
            textValue: ext.name,
            value: ext.id,
        })) ?? []).sort((a, b) => a?.textValue?.localeCompare(b?.textValue) ?? 0),
    ], [providerExtensions, selectedProviderExtensionId])

    const savedExtraProviderIds = React.useMemo(() => {
        return extraProviderIds.filter((id, idx) => {
            return extraProviderOptions.some(option => option.value === id) && extraProviderIds.indexOf(id) === idx
        })
    }, [extraProviderIds, extraProviderOptions])

    const [extraProviderDraft, setExtraProviderDraft] = React.useState<string[]>(savedExtraProviderIds)

    React.useEffect(() => {
        setExtraProviderDraft(savedExtraProviderIds)
    }, [savedExtraProviderIds])

    const extraProvidersChanged = React.useMemo(() => {
        return JSON.stringify(extraProviderDraft) !== JSON.stringify(savedExtraProviderIds)
    }, [extraProviderDraft, savedExtraProviderIds])

    const handleSaveExtraProviders = React.useCallback(() => {
        const next = extraProviderDraft.filter((id, idx) => {
            return extraProviderOptions.some(option => option.value === id) && extraProviderDraft.indexOf(id) === idx
        })
        setExtraProviderIds(next)
    }, [extraProviderDraft, extraProviderOptions, setExtraProviderIds])

    const ts = useThemeSettings()
    const spoiler = useEpisodeSpoilerState(ts, {
        mediaId: entry.mediaId,
        episodeNumber: torrentSearchStreamEpisode?.progressNumber || 0,
        watchedProgress: entry.listData?.progress ?? 0,
        spoilerMode: "blur",
    })


    return (
        <>
            <AppLayoutStack
                className={cn(
                    "space-y-4",
                    type !== "download" && "xl:space-y-0 xl:grid xl:grid-cols-[35%,1fr] xl:gap-4",
                )} data-torrent-search-container
            >

                <div
                    className="space-y-3"
                    data-torrent-search-container-param-container
                >

                    {(type !== "download" && torrentSearchStreamEpisode) &&
                        <div className="hidden xl:block space-y-3" data-torrent-search-container-stream-episode>
                            <h4 className="!mb-4">
                                Select a torrent to stream
                            </h4>
                            <EpisodeCard
                                image={torrentSearchStreamEpisode.episodeMetadata?.image || torrentSearchStreamEpisode.baseAnime?.bannerImage || torrentSearchStreamEpisode.baseAnime?.coverImage?.extraLarge}
                                topTitle={torrentSearchStreamEpisode.episodeTitle || torrentSearchStreamEpisode?.baseAnime?.title?.userPreferred}
                                title={torrentSearchStreamEpisode.displayTitle}
                                isInvalid={torrentSearchStreamEpisode.isInvalid}
                                progressTotal={torrentSearchStreamEpisode.baseAnime?.episodes}
                                progressNumber={torrentSearchStreamEpisode.progressNumber}
                                episodeNumber={torrentSearchStreamEpisode.episodeNumber}
                                length={torrentSearchStreamEpisode.episodeMetadata?.length}
                                watchedProgress={entry.listData?.progress}
                                actionIcon={null}
                                anime={{
                                    id: torrentSearchStreamEpisode.baseAnime?.id,
                                    image: torrentSearchStreamEpisode.baseAnime?.coverImage?.large,
                                    title: torrentSearchStreamEpisode.baseAnime?.title?.userPreferred,
                                }}
                            />
                        </div>}

                    {(type === "torrentstream-select" || type === "torrentstream-select-file") && !!torrentSearchStreamEpisode?.aniDBEpisode && (
                        <div
                            data-torrent-search-magnet-dropzone
                            onDragOver={e => {
                                e.preventDefault()
                                e.dataTransfer.dropEffect = "copy"
                                setMagnetDropActive(true)
                            }}
                            onDragLeave={() => setMagnetDropActive(false)}
                            onDrop={e => {
                                setMagnetDropActive(false)
                                const magnet = extractMagnetFromDataTransfer(e.dataTransfer)
                                if (!magnet) return
                                e.preventDefault()
                                e.stopPropagation()
                                setFileSelectionTorrent(buildManualAnimeTorrentFromMagnet(magnet))
                                toast.info("Loading files from magnet...")
                            }}
                            className={cn(
                                "flex items-center gap-2.5 rounded-xl border border-dashed px-3 py-2.5 text-xs text-[--muted] transition",
                                magnetDropActive
                                    ? "border-brand-400 bg-brand-500/15 text-white"
                                    : "border-[--border] bg-gray-900/40 hover:border-white/25",
                            )}
                        >
                            <BiMagnet className="text-base text-brand-300 shrink-0" />
                            <span>Drop a magnet link here to pick a file and stream for this episode</span>
                        </div>
                    )}

                    <div className="flex flex-wrap gap-3 items-center w-full" data-torrent-search-main-params>
                        <div className="w-[200px]" data-torrent-search-container-param-container-provider-select-container>
                            <Select
                                name="torrentProvider"
                                // leftAddon="Torrent Provider"
                                value={selectedProviderExtension?.id ?? TORRENT_PROVIDER.NONE}
                                onValueChange={setSelectedProviderExtensionId}
                                leftIcon={<LuFileSearch />}
                                options={providerOptions}
                            />
                        </div>

                        <div
                            className="h-10 rounded-[--radius] px-2 flex items-center"
                            data-torrent-search-container-param-container-smart-search-switch-container
                        >
                            <Switch
                                // side="right"
                                label="Smart search"
                                moreHelp={selectedProviderExtension?.settings?.canSmartSearch
                                    ? "Automated search based on given parameters."
                                    : "This provider does not support smart search."}
                                value={searchType === Torrent_SearchType.SMART}
                                onValueChange={v => setSearchType(v ? Torrent_SearchType.SMART : Torrent_SearchType.SIMPLE)}
                                disabled={!selectedProviderExtension?.settings?.canSmartSearch}
                                containerClass="flex-row-reverse gap-1"
                            />
                        </div>

                        <div
                            className="h-10 rounded-[--radius] px-2 flex items-center"
                            data-torrent-search-container-param-container-search-across-providers-switch-container
                        >
                            <Switch
                                label="Search across providers"
                                moreHelp="Runs the same search against saved additional providers."
                                value={searchAcrossProviders}
                                onValueChange={setSearchAcrossProviders}
                                disabled={!extraProviderOptions.length}
                                containerClass="flex-row-reverse gap-1"
                            />
                        </div>

                        {/*{<div*/}
                        {/*    className="h-10 rounded-[--radius] px-2 flex items-center"*/}
                        {/*    data-torrent-search-container-param-container-adult-switch-container*/}
                        {/*>*/}
                        {/*    <Switch*/}
                        {/*        // side="right"*/}
                        {/*        label="Adult"*/}
                        {/*        moreHelp="If enabled, the adult content flag will be passed to the provider."*/}
                        {/*        value={isAdult}*/}
                        {/*        onValueChange={setIsAdult}*/}
                        {/*        containerClass="flex-row-reverse gap-1"*/}
                        {/*    />*/}
                        {/*</div>}*/}
                    </div>

                    {hasProviderSelected && searchAcrossProviders && <div
                        className="flex flex-col gap-2 md:flex-row md:items-end"
                        data-torrent-search-container-extra-providers
                    >
                        <Combobox
                            multiple
                            value={extraProviderDraft}
                            onValueChange={setExtraProviderDraft}
                            options={extraProviderOptions}
                            emptyMessage="No providers found"
                            placeholder="Add providers"
                            label="Additional providers"
                            leftAddon={<LuPlus />}
                            size="sm"
                            fieldClass="w-full md:flex-1"
                            inputValuesContainerClass="max-h-24 overflow-y-auto"
                        />
                        <Button
                            size="sm"
                            intent={extraProvidersChanged ? "primary" : "gray-subtle"}
                            leftIcon={<LuSave />}
                            disabled={!extraProvidersChanged}
                            onClick={handleSaveExtraProviders}
                            className="md:self-end"
                        >
                            Save
                        </Button>
                    </div>}

                    {hasProviderSelected && <>

                        {(searchType === Torrent_SearchType.SMART) &&
                            <AppLayoutStack className="w-full" data-torrent-search-smart-search-container>
                                <div
                                    data-torrent-search-smart-search-provider-param-container
                                    className={cn(
                                        "Sea-TorrentSearchContainer__providerParamContainer flex flex-col items-center flex-wrap justify-around gap-3 md:flex-row w-full border rounded-xl p-3",
                                        {
                                            "hidden": !selectedProviderExtension?.settings?.smartSearchFilters?.includes("episodeNumber") &&
                                                !selectedProviderExtension?.settings?.smartSearchFilters?.includes("resolution")
                                                && !selectedProviderExtension?.settings?.smartSearchFilters?.includes("batch")
                                                && !selectedProviderExtension?.settings?.smartSearchFilters?.includes("bestReleases")
                                                && !selectedProviderExtension?.settings?.smartSearchFilters?.includes("search"),
                                        },
                                    )}
                                >

                                    {selectedProviderExtension?.settings?.smartSearchFilters?.includes("episodeNumber") && <NumberInput
                                        data-torrent-search-smart-search-episode-number-input
                                        label="Episode number"
                                        value={smartSearchEpisode}
                                        disabled={entry?.media?.format === "MOVIE" || smartSearchBest}
                                        onValueChange={(value) => {
                                            startTransition(() => {
                                                setSmartSearchEpisode(value)
                                            })
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                triggerImmediateEpisode()
                                                if (smartSearchEpisode === debouncedSmartSearchEpisode) {
                                                    refetch()
                                                }
                                            }
                                        }}
                                        min={0}
                                        formatOptions={{ useGrouping: false }}
                                        // hideControls
                                        size="sm"
                                        fieldClass={cn(
                                            "flex flex-none w-fit md:justify-end gap-3 space-y-0",
                                            { "opacity-50 cursor-not-allowed pointer-events-none": searchType != Torrent_SearchType.SMART },
                                        )}
                                        fieldLabelClass={cn(
                                            "flex-none self-center font-normal !text-md sm:text-md lg:text-md",
                                        )}
                                        className="max-w-[4rem]"
                                    />}

                                    {selectedProviderExtension?.settings?.smartSearchFilters?.includes("batch") && <Switch
                                        data-torrent-search-smart-search-batch-switch
                                        label="Batches"
                                        value={smartSearchBatch}
                                        onValueChange={setSmartSearchBatch}
                                        disabled={smartSearchBest}
                                        fieldClass={cn(
                                            "flex flex-none w-fit",
                                            { "opacity-50 cursor-not-allowed pointer-events-none": smartSearchBest },
                                        )}
                                        size="sm"
                                        containerClass="flex-row-reverse gap-1"
                                    />}

                                    {selectedProviderExtension?.settings?.smartSearchFilters?.includes("resolution") && <Select
                                        data-torrent-search-smart-search-resolution-select
                                        label="Resolution"
                                        value={smartSearchResolution || "-"}
                                        onValueChange={v => setSmartSearchResolution(v != "-" ? v : "")}
                                        options={[
                                            { value: "-", label: "Any" },
                                            { value: "1080", label: "1080p" },
                                            { value: "720", label: "720p" },
                                            { value: "540", label: "540p" },
                                            { value: "480", label: "480p" },
                                            { value: "2160", label: "2160p" },
                                        ]}
                                        disabled={smartSearchBest || searchType != Torrent_SearchType.SMART}
                                        size="sm"
                                        fieldClass={cn(
                                            "flex flex-none w-fit md:justify-center gap-3 space-y-0",
                                            { "opacity-50 cursor-not-allowed pointer-events-none": searchType != Torrent_SearchType.SMART || smartSearchBest },
                                        )}
                                        fieldLabelClass="flex-none self-center font-normal !text-md sm:text-md lg:text-md"
                                        className="w-[6rem]"
                                    />}

                                    {selectedProviderExtension?.settings?.smartSearchFilters?.includes("bestReleases") && <Switch
                                        data-torrent-search-smart-search-best-releases-switch
                                        label="Best releases"
                                        value={smartSearchBest}
                                        onValueChange={setSmartSearchBest}
                                        fieldClass={cn(
                                            "flex flex-none w-fit",
                                            { "opacity-50 cursor-not-allowed pointer-events-none": !downloadInfo?.canBatch },
                                        )}
                                        size="sm"
                                        containerClass="flex-row-reverse gap-1"
                                    />}

                                </div>

                                {!hasOneWarning && selectedProviderExtension?.settings?.smartSearchFilters?.includes("query") &&
                                    <div className="py-1" data-torrent-search-smart-search-query-input-container>
                                        <TextInput
                                            value={globalFilter ?? ""}
                                            onValueChange={v => setGlobalFilter(v)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter") {
                                                    triggerImmediateSearch()
                                                    if (globalFilter === debouncedGlobalFilter) {
                                                        refetch()
                                                    }
                                                }
                                            }}
                                            placeholder={searchType === Torrent_SearchType.SMART
                                                ? `Refine the title (${entry.media?.title?.romaji})`
                                                : "Search"}
                                            fieldClass="md:max-w-full w-full"
                                            leftIcon={<FiSearch className="text-lg" />}
                                        />
                                    </div>}

                            </AppLayoutStack>}

                        {searchType === Torrent_SearchType.SIMPLE && (
                            <TextInput
                                value={globalFilter}
                                onValueChange={setGlobalFilter}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        triggerImmediateSearch()
                                        if (globalFilter === debouncedGlobalFilter) {
                                            refetch()
                                        }
                                    }
                                }}
                                leftIcon={<FiSearch className="text-lg" />}
                            />
                        )}
                    </>}

                    {hasProviderSelected && Object.keys(warnings)?.map((key) => {
                        if ((warnings as any)[key]) {
                            return <Alert
                                data-torrent-search-container-warning
                                key={key}
                                intent="warning"
                                description={<>
                                    {key === "extensionDoesNotSupportAdult" && "This provider does not support adult content"}
                                    {key === "extensionDoesNotSupportSmartSearch" && "This provider does not support smart search"}
                                    {key === "extensionDoesNotSupportBestRelease" && "This provider does not support best release search"}
                                </>}
                            />
                        }
                        return null
                    })}

                </div>


                {hasProviderSelected ? (
                    <>

                        <div className="space-y-3" data-torrent-search-container-torrents-container>

                            {(type === "torrentstream-select" || type === "torrentstream-select-file" || type === "debridstream-select-file" || type === "debridstream-select") &&
                                <TorrentSearchTorrentStreamBatchHistory
                                    type={type}
                                    entry={entry}
                                    debridInstantAvailability={debridInstantAvailability}
                                    isSpoiler={spoiler.isSpoiler}
                                />}

                            {hasOneWarning && <LuffyError />}
                            {isError && !hasOneWarning && (
                                <LuffyError
                                    title="Search failed"
                                >
                                    <div className="flex flex-col items-center gap-2">
                                        <p className="text-sm text-[--muted]">Failed to retrieve torrents from the provider.</p>
                                        <Button
                                            size="sm"
                                            intent="gray-outline"
                                            onClick={() => refetch()}
                                        >
                                            Retry Search
                                        </Button>
                                    </div>
                                </LuffyError>
                            )}
                            {!isError && !hasOneWarning && (isAutoRetrying || autoRetrySeconds !== undefined) && (
                                <Alert
                                    data-torrent-search-auto-retry
                                    intent="info-basic"
                                    icon={isAutoRetrying
                                        ? <LuLoaderCircle className="text-xl text-blue-500 dark:text-blue-400 animate-spin" />
                                        : <LuClock3 className="text-xl text-blue-500 dark:text-blue-400" />}
                                    description={isAutoRetrying
                                        ? "Checking the provider again..."
                                        : `No matching torrent found. Checking again in ${formatRetryTime(autoRetrySeconds)}.`}
                                />
                            )}
                            {(searchType === Torrent_SearchType.SMART) && !hasOneWarning && !isError && (
                                <>
                                    <TorrentPreviewList
                                        entry={entry}
                                        previews={previews}
                                        isLoading={isLoading}
                                        selectedTorrents={selectedTorrents}
                                        onToggleTorrent={handleToggleTorrent}
                                        debridInstantAvailability={debridInstantAvailability}
                                        type={type}
                                        torrentMetadata={data?.torrentMetadata}
                                        includedSpecialProviders={data?.includedSpecialProviders}
                                        searchAcrossProviders={searchAcrossProviders}
                                        isSpoiler={spoiler.isSpoiler}
                                        // animeMetadata={data?.animeMetadata}
                                    />
                                </>
                            )}

                            {((searchType !== Torrent_SearchType.SMART) && !hasOneWarning && !isError && !previews?.length) && (
                                <>
                                    <TorrentTable
                                        entry={entry}
                                        type={type}
                                        torrents={torrents}
                                        globalFilter={globalFilter}
                                        setGlobalFilter={setGlobalFilter}
                                        smartSearch={false}
                                        supportsQuery
                                        isLoading={isLoading}
                                        isFetching={isFetching}
                                        selectedTorrents={selectedTorrents}
                                        onToggleTorrent={handleToggleTorrent}
                                        debridInstantAvailability={debridInstantAvailability}
                                        animeMetadata={data?.animeMetadata}
                                        torrentMetadata={data?.torrentMetadata}
                                        includedSpecialProviders={data?.includedSpecialProviders}
                                        searchAcrossProviders={searchAcrossProviders}
                                        isSpoiler={spoiler.isSpoiler}
                                    />
                                </>
                            )}
                        </div>

                    </>
                ) : (!!providerExtensions) ? <div className="space-y-2">
                    <LuffyError title="No extension selected" />
                    {!providerExtensions.length && <div className="flex justify-center">
                        <SeaLink href="/extensions">
                            <Button intent="white" leftIcon={<LuPlus />}>
                                Add extensions
                            </Button>
                        </SeaLink>
                    </div>}
                </div> : <div className="space-y-2">
                    <Skeleton className="h-[96px]" />
                    <Skeleton className="h-[96px]" />
                    <Skeleton className="h-[96px]" />
                    <Skeleton className="h-[96px]" />
                </div>}
            </AppLayoutStack>

            {type === "download" && <TorrentDownloadModal
                onToggleTorrent={handleToggleTorrent}
                media={entry.media!!}
                entry={entry}
            />}

            {type === "download" && <TorrentDownloadFileSelection entry={entry} />}

            {(type === "torrentstream-select" || type === "torrentstream-select-file") && <TorrentstreamFileSelectionModal entry={entry} />}
            {type === "debridstream-select-file" && <DebridStreamFileSelectionModal entry={entry} />}
        </>
    )

}

function formatRetryTime(seconds: number | undefined) {
    if (seconds === undefined) return "a moment"
    const minutes = Math.floor(seconds / 60)
    const remaining = seconds % 60
    if (minutes === 0) return `${remaining}s`
    return `${minutes}m ${remaining}s`
}

function TorrentSearchTorrentStreamBatchHistory({ entry, type, debridInstantAvailability, isSpoiler }: {
    entry: Anime_Entry | undefined,
    type: TorrentSelectionType,
    debridInstantAvailability: Record<string, Debrid_TorrentItemInstantAvailability>,
    isSpoiler: boolean
}) {

    const { data: batchHistory } = useGetTorrentstreamBatchHistory(entry?.mediaId, true)

    const { handleStreamSelection: handleTorrentstreamSelection } = useHandleStartTorrentStream()
    const { handleStreamSelection: handleDebridstreamSelection } = useHandleStartDebridStream()
    const { torrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()
    const setTorrentFileSelection = useSetAtom(__torrentSearch_fileSelectionTorrentAtom)
    const setTorrentSearch = useSetAtom(__torrentSearch_selectionAtom)
    const { setAutoPlayTorrent } = useAutoPlaySelectedTorrent()

    if (!batchHistory?.torrent || !entry) return null

    return (
        <AppLayoutStack>
            <h5 className="text-center flex gap-2 items-center"><LuCornerLeftDown className="mt-1" /> Previous selection</h5>

            <TorrentListItem
                torrent={batchHistory?.torrent}
                metadata={batchHistory?.metadata}
                media={entry.media}
                episode={undefined}
                debridCached={((type === "download" || type === "debridstream-select" || type === "debridstream-select-file") && !!batchHistory.torrent.infoHash && !!debridInstantAvailability[batchHistory.torrent.infoHash])}
                isSpoiler={isSpoiler}
                isSelected={false}
                onClick={() => {
                    if (!batchHistory?.torrent || !torrentSearchStreamEpisode?.aniDBEpisode) return
                    if (type === "torrentstream-select") {
                        setAutoPlayTorrent(batchHistory.torrent, entry!)
                        handleTorrentstreamSelection({
                            torrent: batchHistory?.torrent,
                            mediaId: entry!.mediaId,
                            aniDBEpisode: torrentSearchStreamEpisode.aniDBEpisode,
                            episodeNumber: torrentSearchStreamEpisode.episodeNumber,
                            chosenFileIndex: undefined,
                            batchEpisodeFiles: undefined,
                        })
                        setTorrentSearch(undefined)
                    } else if (type === "debridstream-select") {
                        setAutoPlayTorrent(batchHistory.torrent, entry!)
                        handleDebridstreamSelection({
                            torrent: batchHistory?.torrent,
                            mediaId: entry!.mediaId,
                            aniDBEpisode: torrentSearchStreamEpisode.aniDBEpisode,
                            episodeNumber: torrentSearchStreamEpisode.episodeNumber,
                            chosenFileId: "",
                            batchEpisodeFiles: undefined,
                        })
                        setTorrentSearch(undefined)
                    } else if (type === "torrentstream-select-file" || type === "debridstream-select-file") {
                        // Open the drawer to select the file
                        // This opens the file selection drawer
                        setTorrentFileSelection(batchHistory?.torrent)
                    }
                }}
            />
        </AppLayoutStack>
    )
}
