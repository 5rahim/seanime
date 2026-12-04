import { useGetMissingEpisodes } from "@/api/hooks/anime_entries.hooks"
import {
    getMissingEpisodeKey,
    hasMissingEpisodesAtom,
    missingEpisodeCountAtom,
    missingEpisodesAtom,
    missingSilencedEpisodesAtom,
    seenMissingEpisodesAtom,
    unreadMissingEpisodeCountAtom,
} from "@/app/(main)/_atoms/missing-episodes.atoms"
import { usePathname } from "@/lib/navigation"
import { atom } from "jotai"
import { useAtomValue, useSetAtom } from "jotai/react"
import { useEffect } from "react"
import React from "react"

const emptyHasMissingEpisodesAtom = atom(false)

export function useMissingEpisodeCount() {
    return useAtomValue(missingEpisodeCountAtom)
}

export function useUnreadMissingEpisodeCount() {
    return useAtomValue(unreadMissingEpisodeCountAtom)
}

export function useMissingEpisodes() {
    return useAtomValue(missingEpisodesAtom)
}

export function useHasMissingEpisodes(mediaId: number, enabled: boolean = true) {
    const missingEpisodesAtom = React.useMemo(() => {
        if (!enabled) {
            return emptyHasMissingEpisodesAtom
        }

        return hasMissingEpisodesAtom(mediaId)
    }, [enabled, mediaId])

    return useAtomValue(missingEpisodesAtom)
}

/**
 * @description
 * - When the user is not on the main page, send a request to get missing episodes
 */
export function useMissingEpisodesLoader() {
    const pathname = usePathname()
    const setter = useSetAtom(missingEpisodesAtom)
    const silencedSetter = useSetAtom(missingSilencedEpisodesAtom)
    const missingEpisodes = useAtomValue(missingEpisodesAtom)
    const setSeen = useSetAtom(seenMissingEpisodesAtom)

    const { data } = useGetMissingEpisodes(pathname !== "/schedule")

    useEffect(() => {
        setter(data?.episodes ?? [])
        silencedSetter(data?.silencedEpisodes ?? [])
    }, [data])

    useEffect(() => {
        if (pathname !== "/schedule" || !missingEpisodes.length) return
        const next: Record<string, true> = {}
        missingEpisodes.forEach(episode => {
            next[getMissingEpisodeKey(episode)] = true
        })
        setSeen(next)
    }, [pathname, missingEpisodes, setSeen])

    return null
}
