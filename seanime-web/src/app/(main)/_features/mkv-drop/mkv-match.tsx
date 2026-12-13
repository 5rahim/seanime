import type { AL_BaseAnime } from "@/api/generated/types"
import { useAnilistListAnime } from "@/api/hooks/anilist.hooks"
import { SeaImage } from "@/components/shared/sea-image"
import { Button } from "@/components/ui/button"
import { cn } from "@/components/ui/core/styling"
import { Modal } from "@/components/ui/modal"
import { TextInput } from "@/components/ui/text-input"
import { useDebounce } from "@/hooks/use-debounce"
import React from "react"
import { suggestMkvMatch } from "./mkv-match-filename"

type MkvMatchDialogProps = {
    filename: string
    onCancel: () => void
    onSkip: () => void
    onConfirm: (media: AL_BaseAnime, episode: number) => void
}

function normalizeTitle(title: string) {
    return title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
}

export function MkvMatchDialog(props: MkvMatchDialogProps) {
    return <MkvMatchDialogContent key={props.filename} {...props} />
}

function MkvMatchDialogContent({ filename, onCancel, onSkip, onConfirm }: MkvMatchDialogProps) {
    const suggestion = React.useMemo(() => suggestMkvMatch(filename), [filename])
    const [query, setQuery] = React.useState(suggestion.title)
    const [selection, setSelection] = React.useState<AL_BaseAnime>()
    const [episodeInput, setEpisodeInput] = React.useState<string>()

    const search = query.trim()
    const debouncedSearch = useDebounce(search, 250)
    const enabled = debouncedSearch.length >= 2
    const { data, isFetching, isError } = useAnilistListAnime({
        page: 1,
        perPage: 10,
        search: debouncedSearch,
        sort: ["SEARCH_MATCH", "POPULARITY_DESC"],
        isAdult: false,
    }, enabled)

    const searching = search !== debouncedSearch || isFetching
    const results = !enabled || search !== debouncedSearch ? [] : (data?.Page?.media ?? []).filter(media => Boolean(media?.id))
    const normalizedSuggestion = normalizeTitle(suggestion.title)
    const exactMatches = search === suggestion.title && normalizedSuggestion
        ? results.filter(media => Object.values(media.title ?? {}).some(title => title && normalizeTitle(title) === normalizedSuggestion))
        : []
    const selected = selection ?? (exactMatches.length === 1 ? exactMatches[0] : undefined)
    const defaultEpisode = suggestion.episode ?? (selected?.episodes === 1 ? 1 : undefined)
    const episode = episodeInput ?? String(defaultEpisode ?? "")
    const episodeNumber = Number(episode)
    const validEpisode = /^\d+$/.test(episode) && Number.isSafeInteger(episodeNumber) && episodeNumber >= 1
    const exceedsEpisodeCount = Boolean(selected?.episodes && episodeNumber > selected.episodes)

    return (
        <Modal
            open
            onOpenChange={open => { if (!open) onCancel() }}
            title="Identify dropped episode"
            description={<span className="break-all">{filename}</span>}
        >
            <form
                className="space-y-4"
                onSubmit={event => {
                    event.preventDefault()
                    if (selected && validEpisode && !exceedsEpisodeCount) onConfirm(selected, episodeNumber)
                }}
            >
                <TextInput
                    label="Search anime"
                    placeholder="Search AniList by title"
                    value={query}
                    onValueChange={value => {
                        setQuery(value)
                        setSelection(undefined)
                    }}
                />
                <p role="status" className="empty:hidden text-sm text-[--muted]">
                    {search.length < 2 ? "Enter an anime title." : searching ? "Searching AniList…" : isError
                        ? "AniList search failed. Edit the title to try another search."
                        : results.length === 0 ? "No anime found. Try another title." : ""}
                </p>
                {results.length > 0 && (
                    <div className="max-h-60 overflow-y-auto overscroll-contain rounded-lg border border-[--border]" role="group" aria-label="Anime search results">
                        {results.map(media => {
                            const title = media.title?.userPreferred || media.title?.english || media.title?.romaji || `Anime #${media.id}`
                            const alternateTitle = [media.title?.romaji, media.title?.english].find(value => value && value !== title)
                            const cover = media.coverImage?.medium || media.coverImage?.large
                            const metadata = [media.format?.replaceAll("_", " "), media.seasonYear || media.startDate?.year, media.episodes && `${media.episodes} episodes`]
                                .filter(Boolean).join(" · ")
                            return (
                                <button
                                    key={media.id}
                                    type="button"
                                    aria-pressed={selected?.id === media.id}
                                    onClick={() => setSelection(media)}
                                    className={cn(
                                        "flex w-full items-center gap-3 px-3 py-2 text-left focus-visible:outline focus-visible:-outline-offset-2",
                                        selected?.id === media.id ? "bg-brand-500/20" : "hover:bg-white/5",
                                    )}
                                >
                                    {cover && <SeaImage src={cover} alt="" width={32} height={44} className="h-11 w-8 shrink-0 rounded object-cover" />}
                                    <span className="min-w-0">
                                        <span className="block text-sm font-medium">{title}</span>
                                        {(alternateTitle || metadata) && (
                                            <span className="block text-xs text-[--muted]">{[alternateTitle, metadata].filter(Boolean).join(" · ")}</span>
                                        )}
                                    </span>
                                </button>
                            )
                        })}
                    </div>
                )}
                <TextInput
                    label="Episode number"
                    type="number"
                    min={1}
                    max={selected?.episodes || undefined}
                    step={1}
                    inputMode="numeric"
                    placeholder="Enter episode number"
                    value={episode}
                    onValueChange={setEpisodeInput}
                />
                {exceedsEpisodeCount && (
                    <p role="status" className="text-sm text-[--muted]">Enter an episode from 1 to {selected?.episodes} for this anime.</p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" intent="gray-subtle" onClick={onCancel}>Cancel</Button>
                    <Button type="button" intent="gray-outline" onClick={onSkip}>Play without matching</Button>
                    <Button type="submit" disabled={!selected || !validEpisode || exceedsEpisodeCount}>Play episode</Button>
                </div>
            </form>
        </Modal>
    )
}
