import { useAnilistListMissedSequels } from "@/api/hooks/anilist.hooks"
import { MediaEntryCard } from "@/app/(main)/_features/media/_components/media-entry-card"
import { MediaEntryCardSkeleton } from "@/app/(main)/_features/media/_components/media-entry-card-skeleton"
import { isNotInterestedHidden } from "@/app/(main)/_features/not-interested/not-interested"
import { useNotInterestedState } from "@/app/(main)/_features/not-interested/use-not-interested"
import { DiscoverOriginContext, matchesDiscoverOrigin } from "@/app/(main)/discover/_lib/discover-origin"
import { PageWrapper } from "@/components/shared/page-wrapper"
import { Carousel, CarouselContent, CarouselDotButtons } from "@/components/ui/carousel"
import { useInView } from "motion/react"
import React from "react"


export function DiscoverMissedSequelsSection({ title = "You Might Have Missed" }: { title?: string }) {
    const ref = React.useRef(null)
    const isInView = useInView(ref, { once: true })
    const { data, isLoading } = useAnilistListMissedSequels(isInView)
    const notInterested = useNotInterestedState()
    const origin = React.useContext(DiscoverOriginContext)
    const titles = data?.filter(media => matchesDiscoverOrigin(origin, media.countryOfOrigin) && !isNotInterestedHidden(notInterested, media.id))

    if (!isInView && !data) return <div ref={ref} />

    if (!titles?.length) return null

    return (
        <PageWrapper className="space-y-2 z-[5] relative" data-discover-missed-sequels-container>
            <h2>{title}</h2>
            <Carousel
                className="w-full max-w-full"
                gap="xl"
                opts={{
                    align: "start",
                    dragFree: true,
                }}
                autoScroll
            >
                {/*<CarouselMasks />*/}
                <CarouselDotButtons />
                <CarouselContent className="px-6" ref={ref}>
                    {!isLoading ? titles.map(media => {
                        return (
                            <MediaEntryCard
                                key={media.id}
                                media={media}
                                showLibraryBadge
                                showDonghuaBadge={origin !== undefined}
                                containerClassName="basis-[200px] md:basis-[250px] mx-2 mt-8 mb-0"
                                showTrailer
                                type="anime"
                            />
                        )
                    }) : [...Array(10).keys()].map((v, idx) => <MediaEntryCardSkeleton key={idx} />)}
                </CarouselContent>
            </Carousel>
        </PageWrapper>
    )

}
