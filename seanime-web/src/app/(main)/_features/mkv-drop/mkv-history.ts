import type { AL_BaseAnime, Player_PlaybackInfo } from "@/api/generated/types"

export type MkvRecord = {
    path: string
    filename: string
    size: number
    modified: number
    media?: Pick<AL_BaseAnime, "id" | "title" | "coverImage" | "episodes" | "idMal" | "format">
    episode?: number
    position: number
    duration: number
    bookmark?: number
    watched: boolean
}

export function droppedRecord(path: string, file: File, history: MkvRecord[]): MkvRecord {
    const previous = history.find(item => item.path === path)
    if (previous && previous.size === file.size && previous.modified === file.lastModified) return previous
    return { path, filename: file.name, size: file.size, modified: file.lastModified, position: 0, duration: 0, watched: false }
}

export function saveRecord(history: MkvRecord[], item: MkvRecord) {
    return [item, ...history.filter(row => row.path !== item.path)]
}

export function checkpoint(item: MkvRecord, position: number, duration: number, ended = false): MkvRecord {
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position) || (!ended && position <= 0)) return item
    return { ...item, duration, position: ended ? duration : Math.min(position, duration), watched: ended || item.watched }
}

export function mkvPlayback(item: MkvRecord, start = item.watched ? 0 : item.position): Player_PlaybackInfo {
    const number = item.episode ?? 1
    return {
        id: "mkv-drop:" + crypto.randomUUID(),
        target: "mpvcore", renderer: "mpv", playbackType: "localfile",
        playbackUri: item.path, streamUrl: "", streamPath: item.path,
        initialState: { currentTime: start > 0 && start < item.duration ? start : 0 },
        media: item.media,
        episode: {
            type: "main", displayTitle: item.media ? "Episode " + number : item.filename,
            episodeTitle: "", episodeNumber: number, absoluteEpisodeNumber: number, progressNumber: number,
            isDownloaded: true, isInvalid: false, _isNakamaEpisode: false,
        },
    }
}

export function isDroppedMkv(info?: Player_PlaybackInfo | null) {
    return !!info?.id.startsWith("mkv-drop:")
}

export function timestamp(seconds: number) {
    const value = Math.floor(seconds)
    return [Math.floor(value / 3600), Math.floor(value / 60) % 60, value % 60]
        .slice(value >= 3600 ? 0 : 1).map(n => String(n).padStart(2, "0")).join(":")
}
