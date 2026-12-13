import { useUpdateAnimeEntryProgress } from "@/api/hooks/anime_entries.hooks"
import { __anilist_userAnimeListDataAtom } from "@/app/(main)/_atoms/anilist.atoms"
import { mpvCore_stateAtom } from "@/app/(main)/_features/mpv-core/mpv-core.atoms"
import { __isElectronDesktop__ } from "@/types/constants"
import { useAtom, useAtomValue, useStore } from "jotai"
import React from "react"
import { toast } from "sonner"
import { droppedRecord, mkvPlayback, type MkvRecord, saveRecord, timestamp } from "./mkv-history"
import { MkvMatchDialog } from "./mkv-match"
import { matchingMkv, mkvHistory } from "./mkv-session"

function useOpenMkv() {
    const store = useStore()
    return React.useCallback((item: MkvRecord, start?: number) => {
        if (store.get(mpvCore_stateAtom).active) {
            toast.info("Close the current player before opening another file.")
            return
        }
        store.set(mkvHistory, rows => saveRecord(rows, item))
        store.set(matchingMkv, null)
        store.set(mpvCore_stateAtom, draft => {
            draft.active = true
            draft.miniPlayer = false
            draft.loadingState = "Opening MKV…"
            draft.playbackError = null
            draft.playbackInfo = mkvPlayback(item, start)
        })
    }, [store])
}

export function MkvDropManager() {
    const [pending, match] = useAtom(matchingMkv)
    const store = useStore()
    const play = useOpenMkv()
    React.useEffect(() => {
        if (!__isElectronDesktop__) return
        function over(event: DragEvent) {
            if (event.dataTransfer?.types.includes("Files")) event.preventDefault()
        }
        function drop(event: DragEvent) {
            const files = Array.from(event.dataTransfer?.files ?? [])
            if (!files.some(file => /\.mkv$/i.test(file.name))) return
            event.preventDefault()
            event.stopPropagation()
            if (files.length !== 1) return void toast.info("Drop one MKV at a time.")
            if (store.get(mpvCore_stateAtom).active) return void toast.info("Close the current player first.")
            const file = files[0]
            const path = window.electron?.getDroppedFilePath?.(file)
            if (!path || !file.size) return void toast.error("Drop a non-empty MKV from your computer.")
            const history = store.get(mkvHistory)
            const item = droppedRecord(path, file, history)
            if (history.includes(item)) play(item)
            else match(item)
        }
        window.addEventListener("dragover", over)
        window.addEventListener("drop", drop, true)
        return () => {
            window.removeEventListener("dragover", over)
            window.removeEventListener("drop", drop, true)
        }
    }, [store, match, play])

    return pending && <MkvMatchDialog filename={pending.filename} onCancel={() => match(null)}
        onSkip={() => play({ ...pending, media: undefined, episode: undefined })}
        onConfirm={({ id, title, coverImage, episodes, idMal, format }, episode) =>
            play({ ...pending, media: { id, title, coverImage, episodes, idMal, format }, episode })} />
}

function UpdateList({ item }: { item: MkvRecord }) {
    const { media, episode } = item
    const list = useAtomValue(__anilist_userAnimeListDataAtom)
    const update = useUpdateAnimeEntryProgress(media?.id, episode ?? 0)
    if (!media || !episode || (list[media.id]?.progress ?? 0) >= episode) return null
    return <button disabled={update.isPending} className="hover:underline" onClick={() =>
        update.mutate({ mediaId: media.id, malId: media.idMal, episodeNumber: episode, totalEpisodes: media.episodes ?? 0 })
    }>Update list to Ep. {episode}</button>
}

export function MkvShelf() {
    const [rows, setRows] = useAtom(mkvHistory)
    const [, match] = useAtom(matchingMkv)
    const play = useOpenMkv()
    if (!__isElectronDesktop__ || !rows.length) return null
    return <section className="relative z-[4] px-4 my-6 space-y-3">
        <h2>Local MKVs</h2>
        <div className="flex gap-3 overflow-x-auto pb-2">
            {rows.map(item => {
                const title = item.media?.title
                const cover = item.media?.coverImage?.medium
                return <article key={item.path} className="flex gap-3 rounded-xl bg-gray-900 border border-gray-800 p-3 w-96 shrink-0">
                    {cover && <img className="w-20 rounded-lg object-cover" src={cover} alt="" />}
                    <div className="min-w-0 flex-1 space-y-2">
                        <div title={item.path} className="truncate font-semibold">{title?.userPreferred || title?.romaji || item.filename}</div>
                        <div className="text-sm text-gray-300">
                            {item.episode && "Episode " + item.episode + " · "}
                            {item.watched ? "Watched" : timestamp(item.position) + (item.duration ? " / " + timestamp(item.duration) : "")}
                        </div>
                        <div className="flex gap-x-4 gap-y-1 flex-wrap text-sm">
                            <button className="font-bold text-brand-300 hover:underline" onClick={() => play(item)}>
                                {item.watched ? "Replay" : item.position ? "Resume" : "Play"}
                            </button>
                            {item.bookmark !== undefined && <button className="hover:underline" onClick={() => play(item, item.bookmark)}>
                                Bookmark {timestamp(item.bookmark)}
                            </button>}
                            <button className="hover:underline" onClick={() => setRows(items => items.map(row =>
                                row.path === item.path ? { ...row, watched: !row.watched } : row))}>
                                {item.watched ? "Mark unwatched" : "Mark watched"}
                            </button>
                            {item.watched && <UpdateList item={item} />}
                            <button className="text-gray-400 hover:underline" onClick={() => match(item)}>{item.media ? "Change match" : "Identify"}</button>
                            <button className="text-gray-400 hover:underline" onClick={() => {
                                if (window.confirm("Remove this MKV and its saved timestamps from Home? The file will stay on disk.")) {
                                    setRows(items => items.filter(row => row.path !== item.path))
                                }
                            }}>Remove</button>
                        </div>
                    </div>
                </article>
            })}
        </div>
    </section>
}
