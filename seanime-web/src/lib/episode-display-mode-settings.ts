import type { EpisodeDisplayMode } from "@/lib/episode-display-mode"
import { atomWithStorage } from "jotai/utils"

export const episodeDisplayModeAtom = atomWithStorage<EpisodeDisplayMode>(
    "sea-ui-settings-episode-display-mode", "normal", undefined, { getOnInit: true },
)

export const episodeDisplayModeOverridesAtom = atomWithStorage<Partial<Record<number, EpisodeDisplayMode>>>(
    "sea-ui-settings-episode-display-mode-overrides", {}, undefined, { getOnInit: true },
)
