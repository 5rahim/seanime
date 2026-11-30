export type EpisodeDisplayMode = "normal" | "unwatched-first" | "unwatched-only"

export const EPISODE_DISPLAY_MODES = [
    { value: "normal", label: "Normal" },
    { value: "unwatched-first", label: "Unwatched First" },
    { value: "unwatched-only", label: "Unwatched Only" },
] as const

type EpisodeProgress = {
    progressNumber: number
    isInvalid?: boolean
}

type NumberedEpisode = {
    episodeNumber: number
    progressNumber?: number
    isInvalid?: boolean
}

export function isEpisodeWatched(episode: EpisodeProgress | undefined, progress: number | undefined) {
    return !!episode && !episode.isInvalid && episode.progressNumber > 0 && episode.progressNumber <= (progress ?? 0)
}

export function getDisplayedEpisodes<T extends NumberedEpisode>(
    episodes: T[],
    mode: EpisodeDisplayMode,
    progress: number | undefined,
    getProgressEpisode: (episode: T) => EpisodeProgress | undefined = episode =>
        episode.progressNumber === undefined ? undefined : {
            progressNumber: episode.progressNumber,
            isInvalid: episode.isInvalid,
        },
): T[] {
    if (mode === "normal") return episodes

    const watched = (episode: T) => isEpisodeWatched(getProgressEpisode(episode), progress)
    const byNumber = (a: T, b: T) => a.episodeNumber - b.episodeNumber

    if (mode === "unwatched-only") {
        return episodes.filter(episode => !watched(episode)).sort(byNumber)
    }

    return [...episodes].sort((a, b) => Number(watched(a)) - Number(watched(b)) || byNumber(a, b))
}
