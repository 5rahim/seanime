import { useServerMutation, useServerQuery } from "@/api/client/requests"
import { GetContinuityWatchHistoryItem_Variables, UpdateContinuityWatchHistoryItem_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { Continuity_WatchHistory, Continuity_WatchHistoryItemResponse, Nullish } from "@/api/generated/types"
import { useServerStatus } from "@/app/(main)/_hooks/use-server-status"
import { logger } from "@/lib/helpers/debug"
import { useQueryClient } from "@tanstack/react-query"
import React from "react"

/**
 * Returns a positive integer media ID, or null when the value is not a valid AniList media ID.
 * Guards against `undefined`, `null`, empty strings and stringified invalid values such as `"undefined"`.
 */
export function parseContinuityMediaId(mediaId: Nullish<number | string>): number | null {
    if (mediaId === null || mediaId === undefined) return null
    if (typeof mediaId === "string" && mediaId.trim() === "") return null

    const parsed = typeof mediaId === "number" ? mediaId : Number(mediaId)
    if (!Number.isInteger(parsed) || parsed <= 0) return null

    return parsed
}

export function useUpdateContinuityWatchHistoryItem() {
    const qc = useQueryClient()
    return useServerMutation<boolean, UpdateContinuityWatchHistoryItem_Variables>({
        endpoint: API_ENDPOINTS.CONTINUITY.UpdateContinuityWatchHistoryItem.endpoint,
        method: API_ENDPOINTS.CONTINUITY.UpdateContinuityWatchHistoryItem.methods[0],
        mutationKey: [API_ENDPOINTS.CONTINUITY.UpdateContinuityWatchHistoryItem.key],
        onSuccess: async () => {
            await qc.invalidateQueries({ queryKey: [API_ENDPOINTS.CONTINUITY.GetContinuityWatchHistory.key] })
        },
    })
}

export function useGetContinuityWatchHistoryItem(mediaId: Nullish<number | string>) {
    const serverStatus = useServerStatus()
    const parsedMediaId = parseContinuityMediaId(mediaId)
    const enabled = !!serverStatus?.settings?.library?.enableWatchContinuity && parsedMediaId !== null

    return useServerQuery<Continuity_WatchHistoryItemResponse, GetContinuityWatchHistoryItem_Variables>({
        endpoint: API_ENDPOINTS.CONTINUITY.GetContinuityWatchHistoryItem.endpoint.replace(
            "{id}",
            parsedMediaId !== null ? String(parsedMediaId) : "",
        ),
        method: API_ENDPOINTS.CONTINUITY.GetContinuityWatchHistoryItem.methods[0],
        queryKey: [API_ENDPOINTS.CONTINUITY.GetContinuityWatchHistoryItem.key, parsedMediaId],
        enabled,
    })
}

export function useGetContinuityWatchHistory() {
    return useServerQuery<Continuity_WatchHistory>({
        endpoint: API_ENDPOINTS.CONTINUITY.GetContinuityWatchHistory.endpoint,
        method: API_ENDPOINTS.CONTINUITY.GetContinuityWatchHistory.methods[0],
        queryKey: [API_ENDPOINTS.CONTINUITY.GetContinuityWatchHistory.key],
        enabled: true,
    })
}

export function getEpisodePercentageComplete(history: Nullish<Continuity_WatchHistory>, mediaId: number, progressNumber: number) {
    if (!history) return 0
    const item = history[mediaId]
    if (!item || !item.currentTime || !item.duration) return 0
    if (item.episodeNumber !== progressNumber) return 0
    const ratio = item.currentTime / item.duration
    if (ratio >= 0.9 || ratio < 0.05) return 0
    return Math.round(ratio * 100)
}

export function getEpisodeMinutesRemaining(history: Nullish<Continuity_WatchHistory>, mediaId: number, progressNumber: number) {
    if (!history) return 0
    const item = history[mediaId]
    if (!item || !item.currentTime || !item.duration) return 0
    if (item.episodeNumber !== progressNumber) return 0
    const ratio = item.currentTime / item.duration
    if (ratio >= 0.9 || ratio < 0.05) return 0
    return Math.round((item.duration - item.currentTime) / 60)
}

export function useHandleContinuityWithMediaPlayer(playerRef: React.RefObject<HTMLVideoElement>,
    episodeNumber: Nullish<number>,
    mediaId: Nullish<number | string>,
) {
    const serverStatus = useServerStatus()
    const qc = useQueryClient()

    React.useEffect(() => {
        (async () => {
            await qc.invalidateQueries({ queryKey: [API_ENDPOINTS.CONTINUITY.GetContinuityWatchHistory.key] })
            await qc.invalidateQueries({ queryKey: [API_ENDPOINTS.CONTINUITY.GetContinuityWatchHistoryItem.key] })
        })()
    }, [episodeNumber ?? 0])

    const { mutate: updateWatchHistory } = useUpdateContinuityWatchHistoryItem()

    function handleUpdateWatchHistory() {
        if (!serverStatus?.settings?.library?.enableWatchContinuity) return

        const duration = playerRef.current?.duration ?? Number.NaN
        const currentTime = playerRef.current?.currentTime ?? Number.NaN

        if (Number.isFinite(duration) && duration > 0 && Number.isFinite(currentTime) && currentTime > 0) {
            logger("CONTINUITY").info("Watch history updated", {
                currentTime: currentTime,
                duration: duration,
            })

            updateWatchHistory({
                options: {
                    currentTime: currentTime,
                    duration: duration,
                    mediaId: Number(mediaId),
                    episodeNumber: episodeNumber ?? 0,
                    kind: "onlinestream",
                },
            })
        }
    }

    return { handleUpdateWatchHistory }
}

export function useHandleCurrentMediaContinuity(mediaId: Nullish<number | string>) {
    const serverStatus = useServerStatus()
    const parsedMediaId = parseContinuityMediaId(mediaId)

    const { data: watchHistory, isLoading: watchHistoryLoading } = useGetContinuityWatchHistoryItem(parsedMediaId)

    const waitForWatchHistory = watchHistoryLoading && serverStatus?.settings?.library?.enableWatchContinuity

    function getEpisodeContinuitySeekTo(episodeNumber: Nullish<number>, playerCurrentTime: Nullish<number>, playerDuration: Nullish<number>) {
        if (!serverStatus?.settings?.library?.enableWatchContinuity || parsedMediaId === null || !watchHistory || !playerDuration || !episodeNumber) return 0
        const item = watchHistory?.item
        if (!item || !item.currentTime || !item.duration || item.episodeNumber !== episodeNumber) return 0
        if (!(item.currentTime > 0 && item.currentTime < playerDuration) || (item.currentTime / item.duration) > 90) return 0
        logger("CONTINUITY").info("Found last watched time", {
            currentTime: item.currentTime,
            duration: item.duration,
            episodeNumber: item.episodeNumber,
        })
        return item.currentTime
    }

    return {
        watchHistory,
        waitForWatchHistory,
        shouldWaitForWatchHistory: serverStatus?.settings?.library?.enableWatchContinuity,
        getEpisodeContinuitySeekTo,
    }
}
