import type { Player_PlaybackInfo } from "@/api/generated/types"
import { atom, useAtomValue, useSetAtom, useStore } from "jotai"
import { atomWithStorage } from "jotai/utils"
import React from "react"
import { toast } from "sonner"
import { checkpoint, isDroppedMkv, type MkvRecord, timestamp } from "./mkv-history"

export const mkvHistory = atomWithStorage<MkvRecord[]>("soranime-mkv-history-v1", [], undefined, { getOnInit: true })
export const matchingMkv = atom<MkvRecord | null>(null)

export function useMkvCheckpoint() {
    const store = useStore()
    return React.useCallback((info: Player_PlaybackInfo | null, time: number, duration: number, ended = false) => {
        if (!isDroppedMkv(info)) return
        const rows = store.get(mkvHistory)
        const row = rows.find(item => item.path === info?.streamPath)
        if (!row) return
        const next = checkpoint(row, time, duration, ended)
        if (next !== row) store.set(mkvHistory, rows.map(item => item === row ? next : item))
    }, [store])
}

export function MkvControls({ path, time }: { path?: string, time: number }) {
    const item = useAtomValue(mkvHistory).find(row => row.path === path)
    const update = useSetAtom(mkvHistory)
    if (!item) return null
    const patch = (changes: Partial<MkvRecord>) => update(rows => rows.map(row => row.path === path ? { ...row, ...changes } : row))
    return <div className="flex gap-3 text-sm whitespace-nowrap">
        <button type="button" className="hover:underline" onClick={() => {
            patch({ bookmark: time })
            toast.success("Bookmarked " + timestamp(time))
        }}>Bookmark</button>
        <button type="button" className="hover:underline" onClick={() => patch({ watched: !item.watched })}>
            {item.watched ? "✓ Watched" : "Mark watched"}
        </button>
    </div>
}
