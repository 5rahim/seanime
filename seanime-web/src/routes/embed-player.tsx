import { parseContinuityMediaId } from "@/api/hooks/continuity.hooks"
import { AL_BaseAnime } from "@/api/generated/types"
import { VideoCore, VideoCoreProvider } from "@/app/(main)/_features/video-core/video-core"
import { isHLSSrc } from "@/app/(main)/_features/video-core/video-core-hls"
import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/embed-player")({
    validateSearch: (search: Record<string, unknown>) => ({
        url: typeof search.url === "string" ? search.url : "",
        mediaId: parseContinuityMediaId((search.mediaId ?? search.id) as string | number | undefined) ?? undefined,
        animeTitle: typeof search.anime === "string" ? search.anime : "",
        audioOnly: search.audioOnly === "1" || search.audioOnly === 1 || search.audioOnly === true,
    }),
    component: EmbedPlayerPage,
})

function EmbedPlayerPage() {
    const { url, mediaId, animeTitle, audioOnly } = Route.useSearch()

    if (!url) {
        return <div className="w-screen h-screen bg-black text-white flex items-center justify-center">No video source</div>
    }

    // Optional media context for continuity and player metadata. Embeds without it keep working.
    const media: AL_BaseAnime | undefined = mediaId !== undefined
        ? {
            id: mediaId,
            title: animeTitle ? { userPreferred: animeTitle } : undefined,
        }
        : undefined

    return (
        <VideoCoreProvider id="embed-player">
            <div className="w-screen h-screen bg-black">
                {audioOnly && <style>{`[data-vc-element="video"] { visibility: hidden; }`}</style>}
                <VideoCore
                    id="embed-player"
                    inline
                    state={{
                        active: true,
                        playbackInfo: {
                            id: url,
                            playbackType: "url",
                            streamUrl: url,
                            streamType: isHLSSrc(url) ? "hls" : "native",
                            media,
                        },
                        playbackError: null,
                        loadingState: null,
                    }}
                    onTerminateStream={() => {}}
                />
            </div>
        </VideoCoreProvider>
    )
}
