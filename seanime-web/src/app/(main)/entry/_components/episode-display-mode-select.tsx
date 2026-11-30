import { EPISODE_DISPLAY_MODES, type EpisodeDisplayMode } from "@/lib/episode-display-mode"
import { episodeDisplayModeAtom, episodeDisplayModeOverridesAtom } from "@/lib/episode-display-mode-settings"
import { useAtom, useAtomValue } from "jotai"

export function useEpisodeDisplayMode(mediaId: number) {
    const defaultMode = useAtomValue(episodeDisplayModeAtom)
    const [overrides, setOverrides] = useAtom(episodeDisplayModeOverridesAtom)
    const override = overrides[mediaId]

    return {
        mode: override ?? defaultMode,
        defaultMode,
        override,
        onChange: (mode: EpisodeDisplayMode | undefined) => {
            setOverrides(previous => {
                const next = { ...previous }
                if (mode) {
                    next[mediaId] = mode
                } else {
                    delete next[mediaId]
                }
                return next
            })
        },
    }
}

export function EpisodeDisplayModeSelect({ mode, defaultMode, override, onChange }: {
    mode: EpisodeDisplayMode
    defaultMode?: EpisodeDisplayMode
    override?: EpisodeDisplayMode
    onChange: (mode: EpisodeDisplayMode | undefined) => void
}) {
    const defaultLabel = EPISODE_DISPLAY_MODES.find(option => option.value === defaultMode)?.label
    const value = defaultMode ? (override ?? "") : mode

    return (
        <label className="flex flex-wrap items-center gap-2 text-sm">
            <span>Episode display mode</span>
            <select
                className="rounded-md border border-[--border] bg-[--background] py-1.5 pl-2 pr-8 text-sm"
                value={value}
                onChange={event => onChange(EPISODE_DISPLAY_MODES.find(option => option.value === event.currentTarget.value)?.value)}
            >
                {defaultMode && <option value="">Use default ({defaultLabel})</option>}
                {EPISODE_DISPLAY_MODES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
        </label>
    )
}
