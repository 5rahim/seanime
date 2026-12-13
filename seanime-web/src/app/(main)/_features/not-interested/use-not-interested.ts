import { useServerQuery } from "@/api/client/requests"
import { useWebsocketMessageListener } from "@/app/(main)/_hooks/handle-websockets"
import { WSEvents } from "@/lib/server/ws-events"
import { useQueryClient } from "@tanstack/react-query"
import React from "react"
import {
    INACTIVE_NOT_INTERESTED_PAYLOAD,
    normalizeNotInterestedState,
    NotInterestedState,
    NotInterestedStatePayload,
} from "./not-interested"

export const NOT_INTERESTED_ENDPOINT = "/api/v1/extensions/not-interested"
export const NOT_INTERESTED_QUERY_KEY = ["EXTENSIONS-get-not-interested-state"] as const

export function useNotInterestedState(): NotInterestedState {
    const { data } = useServerQuery<NotInterestedStatePayload>({
        endpoint: NOT_INTERESTED_ENDPOINT,
        method: "GET",
        queryKey: [...NOT_INTERESTED_QUERY_KEY],
        staleTime: Infinity,
        gcTime: Infinity,
        refetchOnWindowFocus: false,
        enabled: true,
    })

    return React.useMemo(
        () => normalizeNotInterestedState(data ?? INACTIVE_NOT_INTERESTED_PAYLOAD),
        [data],
    )
}

export function useNotInterestedListener() {
    const qc = useQueryClient()

    useWebsocketMessageListener<NotInterestedStatePayload>({
        type: WSEvents.NOT_INTERESTED_STATE_UPDATED,
        onMessage: (payload) => {
            if (payload) {
                qc.setQueryData([...NOT_INTERESTED_QUERY_KEY], payload)
            } else {
                void qc.invalidateQueries({ queryKey: [...NOT_INTERESTED_QUERY_KEY] })
            }
        },
    })

    const refresh = React.useCallback(() => {
        void qc.invalidateQueries({ queryKey: [...NOT_INTERESTED_QUERY_KEY] })
    }, [qc])

    useWebsocketMessageListener({
        type: WSEvents.PLUGIN_LOADED,
        onMessage: refresh,
    })

    useWebsocketMessageListener({
        type: WSEvents.PLUGIN_UNLOADED,
        onMessage: refresh,
    })

    useWebsocketMessageListener({
        type: WSEvents.EXTENSIONS_RELOADED,
        onMessage: refresh,
    })
}
