import type { AL_StudioSearch_Page_Studios } from "@/api/generated/types"
import { PluginWebviewSlot } from "@/app/(main)/_features/plugin/webview/plugin-webviews"
import { useNotInterestedState } from "@/app/(main)/_features/not-interested/use-not-interested"
import { useServerStatus } from "@/app/(main)/_hooks/use-server-status"
import { DiscoverPageHeader } from "@/app/(main)/discover/_components/discover-page-header"
import { DiscoverTitleSearch } from "@/app/(main)/discover/_components/discover-title-search"
import { DiscoverDonghua } from "@/app/(main)/discover/_containers/discover-donghua"
import { DiscoverStudios } from "@/app/(main)/discover/_containers/discover-studios"
import { DiscoverAiringSchedule } from "@/app/(main)/discover/_containers/discover-airing-schedule"
import { DiscoverMissedSequelsSection } from "@/app/(main)/discover/_containers/discover-missed-sequels"
import { DiscoverPastSeason, DiscoverThisSeason } from "@/app/(main)/discover/_containers/discover-popular"
import { DiscoverTrending } from "@/app/(main)/discover/_containers/discover-trending"
import { DiscoverTrendingCountry } from "@/app/(main)/discover/_containers/discover-trending-country"
import { DiscoverTrendingMovies } from "@/app/(main)/discover/_containers/discover-trending-movies"
import { DiscoverUpcoming } from "@/app/(main)/discover/_containers/discover-upcoming"
import { __discord_pageTypeAtom, discoverOriginAtom, lastDiscoverTabAtom } from "@/app/(main)/discover/_lib/discover.atoms"
import { DISCOVER_ORIGINS, DiscoverOrigin, DiscoverOriginContext } from "@/app/(main)/discover/_lib/discover-origin"
import { RecentReleases } from "@/app/(main)/schedule/_containers/recent-releases"
import { PageWrapper } from "@/components/shared/page-wrapper"
import { StaticTabs } from "@/components/ui/tabs"
import { Select } from "@/components/ui/select"
import { cn } from "@/components/ui/core/styling"
import { Route } from "@/routes/_main/discover"
import { useAtom, useSetAtom } from "jotai/react"
import { motion } from "motion/react"
import React from "react"


export default function Page() {

    const serverStatus = useServerStatus()
    const notInterested = useNotInterestedState()
    const setPageType = useSetAtom(__discord_pageTypeAtom)
    const setLastDiscoverTab = useSetAtom(lastDiscoverTabAtom)
    const { type: searchType = "anime" } = Route.useSearch()
    const [origin, setOrigin] = useAtom(discoverOriginAtom)
    const [studio, setStudio] = React.useState<AL_StudioSearch_Page_Studios>()
    const isCatalog = searchType === "donghua" || searchType === "studios"

    React.useEffect(() => {
        setPageType(isCatalog ? "anime" : searchType)
        setLastDiscoverTab(searchType)
    }, [isCatalog, searchType, setPageType, setLastDiscoverTab])

    React.useEffect(() => {
        if (searchType !== "studios") setStudio(undefined)
    }, [searchType])

    return (
        <DiscoverOriginContext.Provider value={searchType === "anime" ? origin : undefined}>
            {!isCatalog && <DiscoverPageHeader />}
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.12, delay: 0 }}
                className="p-4 sm:p-8 space-y-10 pb-10 relative z-[4]"
                data-discover-page-container
                data-ni-native-managed={notInterested.active ? "true" : undefined}
            >

                <div
                    className={cn("w-full flex justify-center px-0 py-4 sm:px-4", !isCatalog && "lg:absolute lg:-top-10 left-0")}
                    data-discover-page-header-tabs-container
                >
                    <div className="max-w-full border rounded-full overflow-x-auto" data-discover-page-header-tabs-inner-container>
                        <StaticTabs
                            className="h-full py-0 whitespace-nowrap"
                            triggerClass="px-2.5 sm:px-4 py-2 h-full rounded-full border-transparent"
                            pillClass="rounded-full border-transparent"
                            items={[
                                { name: "Anime", isCurrent: searchType === "anime", href: "/discover?type=anime" },
                                { name: "Donghua", isCurrent: searchType === "donghua", href: "/discover?type=donghua" },
                                {
                                    name: "Studios",
                                    isCurrent: searchType === "studios",
                                    href: "/discover?type=studios",
                                    onLinkClick: event => {
                                        if (searchType !== "studios" || !studio || event.button !== 0 ||
                                            event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                                        event.preventDefault()
                                        setStudio(undefined)
                                    },
                                },
                                { name: "Schedule", isCurrent: searchType === "schedule", href: "/discover?type=schedule" },
                                ...(serverStatus?.settings?.library?.enableManga ? [{
                                    name: "Manga",
                                    isCurrent: searchType === "manga",
                                    href: "/discover?type=manga",
                                }] : []),
                            ]}
                        />
                    </div>
                    {/*{!!customSources?.length && <div data-discover-page-header-custom-source-container>*/}
                    {/*    <SeaLink href="/custom-sources">*/}
                    {/*        <Button*/}
                    {/*            leftIcon={<MdDataSaverOn className="text-lg" />}*/}
                    {/*            intent="gray-outline"*/}
                    {/*            // size="lg"*/}
                    {/*            className="rounded-full"*/}
                    {/*            onClick={() => router.push("/search")}*/}
                    {/*        >*/}
                    {/*            Custom sources*/}
                    {/*        </Button>*/}
                    {/*    </SeaLink>*/}
                    {/*</div>}*/}
                    {/*<div data-discover-page-header-advanced-search-container>*/}
                    {/*    <Button*/}
                    {/*        leftIcon={<FaSearch />}*/}
                    {/*        intent="gray-outline"*/}
                    {/*        // size="lg"*/}
                    {/*        className="rounded-full"*/}
                    {/*        onClick={() => router.push("/search")}*/}
                    {/*    >*/}
                    {/*        Advanced search*/}
                    {/*    </Button>*/}
                    {/*</div>*/}
                </div>

                <PluginWebviewSlot slot="after-discover-screen-header" />

                {searchType === "anime" && <PageWrapper
                    key="anime"
                    className="relative 2xl:order-first pb-10 pt-4 space-y-8"
                    {...{
                        initial: { opacity: 0, y: 12 },
                        animate: { opacity: 1, y: 0 },
                        transition: {
                            duration: 0.12,
                        },
                    }}
                    data-discover-page-anime-container
                >
                        <div className="flex flex-col sm:flex-row sm:items-end gap-3 z-[20] relative">
                            <DiscoverTitleSearch autoFocus className="w-full sm:max-w-md" />
                            <Select
                                label="Origin"
                                options={[...DISCOVER_ORIGINS]}
                                value={origin}
                                onValueChange={value => setOrigin(value as DiscoverOrigin)}
                                className="w-full sm:max-w-56"
                            />
                        </div>
                        <div className="space-y-2 z-[5] relative" data-discover-page-anime-trending-container>
                            <h2>Trending Right Now</h2>
                            <DiscoverTrending />
                        </div>
                        <RecentReleases />
                        <div className="space-y-2 z-[5] relative" data-discover-page-anime-highest-rated-container>
                            <h2>Top of the Season</h2>
                            <DiscoverThisSeason />
                        </div>
                        <div className="space-y-2 z-[5] relative" data-discover-page-anime-highest-rated-container>
                            <h2>Best of Last Season</h2>
                            <DiscoverPastSeason />
                        </div>
                        <DiscoverMissedSequelsSection />
                        <div className="space-y-2 z-[5] relative" data-discover-page-anime-upcoming-container>
                            <h2>Coming Soon</h2>
                            <DiscoverUpcoming />
                        </div>
                        <div className="space-y-2 z-[5] relative" data-discover-page-anime-trending-movies-container>
                            <h2>Trending Movies</h2>
                            <DiscoverTrendingMovies />
                        </div>
                        {/*<div className="space-y-2 z-[5] relative">*/}
                        {/*    <h2>Popular shows</h2>*/}
                        {/*    <DiscoverPopular />*/}
                        {/*</div>*/}
                    </PageWrapper>}
                    {searchType === "donghua" && <PageWrapper key="donghua" className="space-y-6 pb-10">
                        <DiscoverDonghua />
                    </PageWrapper>}
                    {searchType === "studios" && <PageWrapper key="studios" className="space-y-6 pb-10">
                        <DiscoverStudios studio={studio} onSelectStudio={setStudio} />
                    </PageWrapper>}
                    {searchType === "schedule" && <PageWrapper
                        key="schedule"
                        className="relative 2xl:order-first pb-10 pt-4"
                        data-discover-page-schedule-container
                        {...{
                            initial: { opacity: 0, y: 12 },
                            animate: { opacity: 1, y: 0 },
                            transition: {
                                duration: 0.12,
                            },
                        }}
                    >
                        <DiscoverAiringSchedule />
                    </PageWrapper>}
                    {searchType === "manga" && <PageWrapper
                        key="manga"
                        className="relative 2xl:order-first pb-10 pt-4"
                        data-discover-page-manga-container
                        {...{
                            initial: { opacity: 0, y: 12 },
                            animate: { opacity: 1, y: 0 },
                            transition: {
                                duration: 0.12,
                            },
                        }}
                    >
                        {/*<div className="space-y-2 z-[5] relative">*/}
                        {/*    <h2>Trending right now</h2>*/}
                        {/*    <DiscoverTrendingMangaAll />*/}
                        {/*</div>*/}
                        <div className="space-y-2 z-[5] relative" data-discover-page-manga-trending-container>
                            <h2>Trending Manga</h2>
                            <DiscoverTrendingCountry country="JP" forDiscoverHeader />
                        </div>
                        <div className="space-y-2 z-[5] relative" data-discover-page-manga-trending-manhwa-container>
                            <h2>Trending Manhwa</h2>
                            <DiscoverTrendingCountry country="KR" />
                        </div>
                        <div className="space-y-2 z-[5] relative" data-discover-page-manga-trending-manhua-container>
                            <h2>Trending Manhua</h2>
                            <DiscoverTrendingCountry country="CN" />
                        </div>
                        {/*<div className="space-y-2 z-[5] relative">*/}
                        {/*    <DiscoverMangaSearchBar />*/}
                        {/*</div>*/}
                    </PageWrapper>}

            </motion.div>
        </DiscoverOriginContext.Provider>
    )
}
