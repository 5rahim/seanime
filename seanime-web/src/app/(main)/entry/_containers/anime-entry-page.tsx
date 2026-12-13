import { Anime_Entry } from "@/api/generated/types"
import { useGetAnilistAnimeDetails } from "@/api/hooks/anilist.hooks"
import { useGetAnimeEntry } from "@/api/hooks/anime_entries.hooks"
import { useListAnimeEntryEpisodeTabExtensions } from "@/api/hooks/extensions.hooks"
import { MediaEntryCharactersSection } from "@/app/(main)/_features/media/_components/media-entry-characters-section"
import { MediaEntryPageLoadingDisplay } from "@/app/(main)/_features/media/_components/media-entry-page-loading-display"
import { usePluginAnimeEntryEpisodeTabs } from "@/app/(main)/_features/plugin/plugin-entry-episode-tabs"
import {
    getPluginEpisodeTabExtensionId,
    getPluginEpisodeTabViewId,
    PluginAnimeEntryEpisodeTab,
    PluginAnimeEntryEpisodeTabContent,
    PluginAnimeEntryTabIcon,
} from "@/app/(main)/_features/plugin/plugin-entry-episode-tabs"
import { PluginWebviewSlot } from "@/app/(main)/_features/plugin/webview/plugin-webviews"
import { useSeaCommandInject } from "@/app/(main)/_features/sea-command/use-inject"

import { vc_isFullscreen } from "@/app/(main)/_features/video-core/video-core-atoms"
import { useServerStatus } from "@/app/(main)/_hooks/use-server-status"
import { MetaSection } from "@/app/(main)/entry/_components/meta-section"
import { RelationsRecommendationsSection } from "@/app/(main)/entry/_components/relations-recommendations-section"
import { DebridStreamPage } from "@/app/(main)/entry/_containers/debrid-stream/debrid-stream-page"
import { ENTRY_VIEW_SHELL_TRANSITION, ENTRY_VIEW_TRANSITION } from "@/app/(main)/entry/_containers/entry-view-transition"
import { EpisodeSection } from "@/app/(main)/entry/_containers/episode-list/episode-section"
import { __torrentSearch_selectionAtom, TorrentSearchDrawer } from "@/app/(main)/entry/_containers/torrent-search/torrent-search-drawer"
import { TorrentStreamPage } from "@/app/(main)/entry/_containers/torrent-stream/torrent-stream-page"
import { OnlinestreamPage } from "@/app/(main)/onlinestream/_containers/onlinestream-page"
import { PageWrapper } from "@/components/shared/page-wrapper"
import { cn } from "@/components/ui/core/styling"
import { StaticTabs } from "@/components/ui/tabs"
import { usePathname, useRouter, useSearchParams } from "@/lib/navigation"
import { atom, useAtomValue } from "jotai"
import { useAtom, useSetAtom } from "jotai/react"
import React from "react"
import { FiGlobe } from "react-icons/fi"
import { HiOutlineServerStack } from "react-icons/hi2"
import { IoLibraryOutline } from "react-icons/io5"
import { PiMonitorPlayDuotone } from "react-icons/pi"
import { useUnmount } from "react-use"

export const __anime_entryPageViewAtom = atom<string>("library")

function getAutomaticAnimeEntryView(entry: Anime_Entry | undefined, serverStatus: ReturnType<typeof useServerStatus>) {
    if (entry?.libraryData) return "library"
    if (serverStatus?.debridSettings?.enabled) return "debridstream"
    if (serverStatus?.torrentstreamSettings?.enabled) return "torrentstream"
    if (serverStatus?.settings?.library?.enableOnlinestream) return "onlinestream"
    return "library"
}

function isBuiltInAnimeEntryViewAvailable(view: string, serverStatus: ReturnType<typeof useServerStatus>) {
    switch (view) {
        case "library":
            return true
        case "debridstream":
            return !!serverStatus?.debridSettings?.enabled
        case "torrentstream":
            return !!serverStatus?.torrentstreamSettings?.enabled
        case "onlinestream":
            return !!serverStatus?.settings?.library?.enableOnlinestream
        default:
            return false
    }
}

function getPluginSourceId(source: string | null | undefined) {
    if (!source) return ""
    if (source.startsWith("ext:")) return source.slice("ext:".length)
    if (source.startsWith("episodeTab:")) return getPluginEpisodeTabExtensionId(source)
    return ""
}

function resolveInitialEntryView(params: {
    animeEntry: Anime_Entry | undefined
    animeEntryLoading: boolean
    serverStatus: ReturnType<typeof useServerStatus>
    tab: string | null
    registeredEpisodeTabExtensions: Array<{ id: string }> | undefined
    registeredEpisodeTabExtensionsFetched: boolean
    registeredEpisodeTabExtensionIds: Set<string>
}): { view: string | null, ready: boolean } {
    const {
        animeEntry,
        animeEntryLoading,
        serverStatus,
        tab,
        registeredEpisodeTabExtensions,
        registeredEpisodeTabExtensionsFetched,
        registeredEpisodeTabExtensionIds,
    } = params

    if (animeEntryLoading || !serverStatus?.settings) {
        return { view: null, ready: false }
    }

    if (animeEntry?.media?.status === "NOT_YET_RELEASED") {
        return { view: "library", ready: true }
    }

    const automaticView = getAutomaticAnimeEntryView(animeEntry, serverStatus)

    if (tab) {
        const pluginId = getPluginSourceId(tab)
        if (pluginId) {
            if (!registeredEpisodeTabExtensions && !registeredEpisodeTabExtensionsFetched) {
                return { view: null, ready: false }
            }
            if (registeredEpisodeTabExtensionIds.has(pluginId)) {
                return { view: getPluginEpisodeTabViewId(pluginId), ready: true }
            }
        } else if (isBuiltInAnimeEntryViewAvailable(tab, serverStatus)) {
            return { view: tab, ready: true }
        }
    }

    const defaultSource = serverStatus?.settings?.library?.defaultPlaybackSource || ""
    const pluginId = getPluginSourceId(defaultSource)
    if (pluginId) {
        if (!registeredEpisodeTabExtensions && !registeredEpisodeTabExtensionsFetched) {
            return { view: null, ready: false }
        }
        if (registeredEpisodeTabExtensionIds.has(pluginId)) {
            return { view: getPluginEpisodeTabViewId(pluginId), ready: true }
        }
    } else if (defaultSource && isBuiltInAnimeEntryViewAvailable(defaultSource, serverStatus)) {
        return { view: defaultSource, ready: true }
    }

    return { view: automaticView, ready: true }
}

export function useAnimeEntryPageView() {
    const [currentView, setView] = useAtom(__anime_entryPageViewAtom)

    const isLibraryView = currentView === "library"
    const isTorrentStreamingView = currentView === "torrentstream"
    const isDebridStreamingView = currentView === "debridstream"
    const isOnlineStreamingView = currentView === "onlinestream"
    const isPluginEpisodeTabView = currentView.startsWith("episodeTab:")

    function toggleTorrentStreamingView() {
        setView(p => p === "torrentstream" ? "library" : "torrentstream")
    }

    function toggleDebridStreamingView() {
        setView(p => p === "debridstream" ? "library" : "debridstream")
    }

    function toggleOnlineStreamingView() {
        setView(p => p === "onlinestream" ? "library" : "onlinestream")
    }

    return {
        currentView,
        setView,
        isLibraryView,
        isTorrentStreamingView,
        isDebridStreamingView,
        isOnlineStreamingView,
        isPluginEpisodeTabView,
        toggleTorrentStreamingView,
        toggleDebridStreamingView,
        toggleOnlineStreamingView,
    }
}

export function AnimeEntryPage() {

    const serverStatus = useServerStatus()
    const router = useRouter()
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const mediaId = pathname.startsWith("/entry") ? searchParams.get("id") : null
    const tab = searchParams.get("tab")
    const { data: animeEntry, isLoading: animeEntryLoading } = useGetAnimeEntry(mediaId)
    const { data: animeDetails, isLoading: animeDetailsLoading } = useGetAnilistAnimeDetails(mediaId)
    const { data: registeredEpisodeTabExtensions, isFetched: registeredEpisodeTabExtensionsFetched } = useListAnimeEntryEpisodeTabExtensions()
    const vc_fullscreen = useAtomValue(vc_isFullscreen)

    const { currentView, setView } = useAnimeEntryPageView()
    const switchedView = React.useRef(false)

    const pluginEpisodeTabs = usePluginAnimeEntryEpisodeTabs({
        mediaId: Number(mediaId),
        setView,
        currentView,
    })

    const registeredEpisodeTabExtensionIds = React.useMemo(() => {
        return new Set((registeredEpisodeTabExtensions ?? []).map(ext => ext.id))
    }, [registeredEpisodeTabExtensions])

    const resolvedInitialView = React.useMemo(() => resolveInitialEntryView({
        animeEntry,
        animeEntryLoading,
        serverStatus,
        tab,
        registeredEpisodeTabExtensions,
        registeredEpisodeTabExtensionsFetched,
        registeredEpisodeTabExtensionIds,
    }), [
        animeEntry,
        animeEntryLoading,
        serverStatus,
        tab,
        registeredEpisodeTabExtensions,
        registeredEpisodeTabExtensionsFetched,
        registeredEpisodeTabExtensionIds,
    ])

    React.useLayoutEffect(() => {
        if (!animeEntry) return
        try {
            if (animeEntry?.media?.title?.userPreferred) {
                document.title = `${animeEntry?.media?.title?.userPreferred} | Seanime`
            }
            // switchedView.current = false
        }
        catch {
        }
    }, [animeEntry])

    const mediaIdRef = React.useRef(mediaId)
    const isPendingInitialSwitch = !switchedView.current || mediaIdRef.current !== mediaId
    const effectiveView = isPendingInitialSwitch && resolvedInitialView.view ? resolvedInitialView.view : currentView

    React.useLayoutEffect(() => {
        if (mediaIdRef.current !== mediaId) {
            switchedView.current = false
            mediaIdRef.current = mediaId
        }

        if (animeEntryLoading || !mediaId) {
            switchedView.current = false
            return
        }

        if (switchedView.current) return
        if (!resolvedInitialView.ready || !resolvedInitialView.view) return

        switchedView.current = true
        setView(resolvedInitialView.view)
    }, [animeEntryLoading, mediaId, resolvedInitialView, setView])

    React.useEffect(() => {
            if (!effectiveView.startsWith("episodeTab:")) return
            if (!serverStatus?.settings) return

            const pluginId = getPluginEpisodeTabExtensionId(effectiveView)
            if (!pluginId) return

            const automaticView = getAutomaticAnimeEntryView(animeEntry, serverStatus)
            if (registeredEpisodeTabExtensions && !registeredEpisodeTabExtensionIds.has(pluginId)) {
                setView(automaticView)
                return
            }

            if (pluginEpisodeTabs.renderedExtensionIds.includes(pluginId) && !pluginEpisodeTabs.selectedTab) {
                setView(automaticView)
            }
        },
        [effectiveView, animeEntry, serverStatus, registeredEpisodeTabExtensions, registeredEpisodeTabExtensionIds,
            pluginEpisodeTabs.renderedExtensionIds, pluginEpisodeTabs.selectedTab])

    React.useEffect(() => {
        if (!pathname.startsWith("/entry")) return

        if (!mediaId || (!animeEntryLoading && !animeEntry)) {
            router.push("/")
        }
    }, [animeEntry, animeEntryLoading, pathname, mediaId])

    // Reset view when unmounting
    useUnmount(() => {
        setView("library")
    })

    const setTorrentSearchDrawer = useSetAtom(__torrentSearch_selectionAtom)

    const { inject, remove } = useSeaCommandInject()
    React.useEffect(() => {
        inject("anime-entry-navigation", {
            items: [
                ...[{
                    id: "library",
                    description: "Downloaded episodes",
                    show: currentView !== "library",
                },
                    {
                        id: "torrentstream",
                        description: "Torrent streaming",
                        show: serverStatus?.torrentstreamSettings?.enabled && currentView !== "torrentstream",
                    },
                    {
                        id: "debridstream",
                        description: "Debrid streaming",
                        show: serverStatus?.debridSettings?.enabled && currentView !== "debridstream",
                    },
                    {
                        id: "onlinestream",
                        description: "Online streaming",
                        show: serverStatus?.settings?.library?.enableOnlinestream && currentView !== "onlinestream",
                    },
                ].map(item => ({
                    id: item.id,
                    value: item.id,
                    heading: "Views",
                    data: item,
                    render: () => <div>{item.description}</div>,
                    onSelect: () => setView(item.id as any),
                    shouldShow: () => !!item.show,
                })),
                {
                    id: "download",
                    value: "download",
                    render: () => <div>Download torrents</div>,
                    heading: "Views",
                    data: "download torrents",
                    onSelect: () => setTorrentSearchDrawer("download"),
                    shouldShow: () => currentView === "library",
                },
                ...pluginEpisodeTabs.tabs.map(tab => ({
                    id: tab.viewId,
                    value: tab.viewId,
                    heading: "Views",
                    data: { description: tab.name },
                    render: () => <div>{tab.name}</div>,
                    onSelect: () => setView(tab.viewId),
                    shouldShow: () => currentView !== tab.viewId,
                })),
            ],
            filter: ({ item, input }) => {
                if (!input) return true
                return item.data?.description?.toLowerCase().startsWith(input.toLowerCase())
            },
            priority: -1,
        })

        return () => remove("anime-entry-navigation")
    }, [currentView, pluginEpisodeTabs.tabs, serverStatus])

    const serializedMedia = React.useMemo(() => JSON.stringify(animeEntry?.media), [animeEntry?.media])
    const serializedListData = React.useMemo(() => JSON.stringify(animeEntry?.listData), [animeEntry?.listData])

    if (animeEntryLoading) return <MediaEntryPageLoadingDisplay />
    if (!animeEntry) return null

    const bottomSection = <>
        <PluginWebviewSlot slot="after-anime-entry-episode-list" />
        <MediaEntryCharactersSection details={animeDetails} loading={animeDetailsLoading} />
        <RelationsRecommendationsSection entry={animeEntry} details={animeDetails} loading={animeDetailsLoading} />
    </>

    return (
        <div data-anime-entry-page data-media={serializedMedia} data-anime-entry-list-data={serializedListData}>
            <MetaSection entry={animeEntry} details={animeDetails} detailsLoading={animeDetailsLoading} />

            <div
                data-anime-entry-page-content-container
                className={cn(
                    "px-4 md:px-8 relative z-[8]",
                    (effectiveView === "onlinestream" && vc_fullscreen) && "z-[100]",
                )}
            >
                <PageWrapper
                    data-anime-entry-page-content
                    className={cn(
                        "relative 2xl:order-first pb-10 lg:min-h-[calc(100vh-10rem)]",
                        (effectiveView === "onlinestream" && vc_fullscreen) && "z-[100]",
                    )}
                    {...ENTRY_VIEW_SHELL_TRANSITION}
                >
                    <PluginWebviewSlot slot="before-anime-entry-episode-list" />

                    {(effectiveView === "library") && <PageWrapper
                        data-anime-entry-page-episode-list-view
                        key="episode-list"
                        className="relative 2xl:order-first pb-10"
                        {...ENTRY_VIEW_TRANSITION}
                    >
                        <div className="h-10" />
                        <EpisodeSection
                            entry={animeEntry}
                            details={animeDetails}
                            bottomSection={null}
                        />
                    </PageWrapper>}

                    {effectiveView === "torrentstream" &&
                        <TorrentStreamPage
                            key="torrent-streaming-episodes"
                            entry={animeEntry}
                        />}

                    {effectiveView === "debridstream" &&
                        <DebridStreamPage
                            key="debrid-streaming-episodes"
                            entry={animeEntry}
                        />}

                    {pluginEpisodeTabs.selectedTab && effectiveView === pluginEpisodeTabs.selectedTab.viewId && <PageWrapper
                        data-anime-entry-page-plugin-episode-tab-view
                        key={pluginEpisodeTabs.selectedTab.viewId}
                        className="relative 2xl:order-first pb-10"
                        {...ENTRY_VIEW_TRANSITION}
                    >
                        <PluginAnimeEntryEpisodeTabContent
                            entry={animeEntry}
                            tab={pluginEpisodeTabs.selectedTab}
                            episodeCollection={pluginEpisodeTabs.selectedEpisodeCollection}
                            onSelectEpisode={pluginEpisodeTabs.selectEpisode}
                        />
                    </PageWrapper>}

                    {effectiveView === "onlinestream" && <PageWrapper
                        data-anime-entry-page-online-streaming-view
                        key="online-streaming-episodes"
                        className={cn(
                            "relative 2xl:order-first pb-10 lg:pt-0",
                            (effectiveView === "onlinestream" && vc_fullscreen) && "z-[100]",
                        )}
                        {...ENTRY_VIEW_TRANSITION}
                    >
                        <div className="h-10 lg:h-0" />
                        <div className="space-y-4" data-anime-entry-page-online-streaming-view-content>
                            <OnlinestreamPage
                                animeEntry={animeEntry}
                                animeEntryLoading={animeEntryLoading}
                                hideBackButton
                            />
                        </div>
                    </PageWrapper>}

                    <div className="space-y-10 mt-10">
                        {bottomSection}
                    </div>

                    <PluginWebviewSlot slot="anime-screen-bottom" />
                </PageWrapper>
            </div>

            <TorrentSearchDrawer entry={animeEntry} />
        </div>
    )
}

type EntrySectionTabs = {
    children?: React.ReactNode
    entry: Anime_Entry
    pluginTabs?: PluginAnimeEntryEpisodeTab[]
}

export function EntrySectionTabs(props: EntrySectionTabs) {

    const {
        children,
        entry,
        pluginTabs = [],
        ...rest
    } = props

    const serverStatus = useServerStatus()

    const {
        currentView,
        isLibraryView,
        setView,
        isTorrentStreamingView,
        toggleTorrentStreamingView,
        isDebridStreamingView,
        toggleDebridStreamingView,
        isOnlineStreamingView,
        toggleOnlineStreamingView,
    } = useAnimeEntryPageView()

    if (
        !entry ||
        entry.media?.status === "NOT_YET_RELEASED") return null

    if (
        !serverStatus?.torrentstreamSettings?.enabled &&
        !serverStatus?.debridSettings?.enabled &&
        !serverStatus?.settings?.library?.enableOnlinestream &&
        pluginTabs.length === 0
    ) return null

    return (
        <>
            <div
                className="mx-auto lg:mx-0 overflow-hidden"
                data-anime-entry-page-tabs-container
            >
                <StaticTabs
                    className="lg:h-12 w-fit flex-wrap lg:flex-nowrap overflow-hidden justify-center lg:justify-start"
                    triggerClass="px-4 h-full text-[1.1rem] data-[current=true]:!text-[1.1rem] border border-transparent data-[current=true]:text-white opacity-80 --data-[current=true]:border-gray-600/50 data-[current=true]:opacity-100 data-[current=true]:bg-gray-300 data-[current=true]:bg-opacity-5 rounded-xl data-[current=false]:scale-95 lg:scale-100"
                    pillClass="border-transparent"
                    iconClass="size-5 hidden data-[current=true]:block"
                    items={[
                        { name: "Local library", iconType: IoLibraryOutline, isCurrent: isLibraryView, onClick: () => setView("library") },
                        ...(serverStatus?.torrentstreamSettings?.enabled ? [{
                            name: "Torrent streaming",
                            iconType: PiMonitorPlayDuotone,
                            isCurrent: isTorrentStreamingView,
                            onClick: () => setView("torrentstream"),
                        }] : []),
                        ...(serverStatus?.debridSettings?.enabled ? [{
                            name: "Debrid streaming",
                            iconType: HiOutlineServerStack,
                            isCurrent: isDebridStreamingView,
                            onClick: () => setView("debridstream"),
                        }] : []),
                        ...(serverStatus?.settings?.library?.enableOnlinestream ? [{
                            name: "Online streaming",
                            iconType: FiGlobe,
                            isCurrent: isOnlineStreamingView,
                            onClick: () => setView("onlinestream"),
                        }] : []),
                        ...pluginTabs.map(tab => ({
                            name: tab.name,
                            icon: <PluginAnimeEntryTabIcon
                                icon={tab.icon}
                                className="mr-2 hidden group-data-[current=true]/staticTabs__trigger:block"
                            />,
                            isCurrent: currentView === tab.viewId,
                            onClick: () => setView(tab.viewId),
                        })),
                    ]}
                />
            </div>
        </>
    )
}
