import { useAnilistListAnime } from "@/api/hooks/anilist.hooks"
import { SeaImage } from "@/components/shared/sea-image"
import { cn } from "@/components/ui/core/styling"
import { TextInput } from "@/components/ui/text-input"
import { useDebounce } from "@/hooks/use-debounce"
import { useRouter } from "@/lib/navigation"
import React from "react"
import { FiSearch, FiX } from "react-icons/fi"

export interface DiscoverTitleSearchProps {
    autoFocus?: boolean
    className?: string
}

export function DiscoverTitleSearch({ autoFocus = false, className }: DiscoverTitleSearchProps) {
    const router = useRouter()
    const [query, setQuery] = React.useState("")
    const debouncedQuery = useDebounce(query.trim(), 250)
    const [open, setOpen] = React.useState(false)
    const [activeIndex, setActiveIndex] = React.useState(0)

    const inputRef = React.useRef<HTMLInputElement | null>(null)
    const containerRef = React.useRef<HTMLDivElement | null>(null)

    const enabled = debouncedQuery.length >= 2
    const { data, isLoading, isFetching } = useAnilistListAnime(
        {
            page: 1,
            perPage: 10,
            search: debouncedQuery || undefined,
            sort: ["SEARCH_MATCH", "POPULARITY_DESC"],
            isAdult: false,
        },
        enabled,
    )

    const results = React.useMemo(
        () => (data?.Page?.media ?? []).filter((item): item is NonNullable<typeof item> => Boolean(item?.id)),
        [data],
    )

    // Auto-focus when opening the Discover tab unless a dialog or another input is active.
    React.useEffect(() => {
        if (!autoFocus) return
        const tryFocus = () => {
            if (document.querySelector('[role="dialog"]')) return
            const active = document.activeElement
            if (active && active !== document.body && active !== document.documentElement) return
            inputRef.current?.focus({ preventScroll: true })
        }
        const raf = requestAnimationFrame(tryFocus)
        const timer = window.setTimeout(tryFocus, 60)
        return () => {
            cancelAnimationFrame(raf)
            window.clearTimeout(timer)
        }
    }, [autoFocus])

    React.useEffect(() => {
        setActiveIndex(0)
    }, [debouncedQuery, results.length])

    React.useEffect(() => {
        const handleMouseDown = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setOpen(false)
            }
        }
        document.addEventListener("mousedown", handleMouseDown)
        return () => document.removeEventListener("mousedown", handleMouseDown)
    }, [])

    const navigateToEntry = React.useCallback((mediaId: number) => {
        setOpen(false)
        router.push(`/entry?id=${mediaId}`)
    }, [router])

    const navigateToSearch = React.useCallback(() => {
        const trimmed = query.trim()
        setOpen(false)
        router.push(trimmed ? `/search?title=${encodeURIComponent(trimmed)}` : "/search")
    }, [query, router])

    const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Escape") {
            if (open) {
                setOpen(false)
            } else if (query) {
                setQuery("")
            }
            return
        }
        if (event.key === "ArrowDown") {
            event.preventDefault()
            if (!open && query.trim().length >= 2) setOpen(true)
            if (results.length > 0) {
                setActiveIndex(prev => (prev + 1) % results.length)
            }
            return
        }
        if (event.key === "ArrowUp") {
            event.preventDefault()
            if (results.length > 0) {
                setActiveIndex(prev => (prev - 1 + results.length) % results.length)
            }
            return
        }
        if (event.key === "Enter") {
            event.preventDefault()
            const chosen = results[activeIndex] ?? results[0]
            if (chosen) {
                navigateToEntry(chosen.id)
            } else if (query.trim().length > 0) {
                navigateToSearch()
            }
        }
    }

    const showDropdown = open && query.trim().length >= 2

    return (
        <div ref={containerRef} className={cn("relative", className)} data-discover-title-search>
            <TextInput
                ref={inputRef}
                label="Search title"
                placeholder="Search title..."
                aria-label="Search title"
                leftIcon={<FiSearch />}
                rightIcon={query.length > 0 ? (
                    <button
                        type="button"
                        aria-label="Clear search"
                        className="pointer-events-auto text-[--muted] hover:text-white transition p-0.5 cursor-pointer"
                        onClick={() => {
                            setQuery("")
                            setOpen(false)
                            inputRef.current?.focus({ preventScroll: true })
                        }}
                    >
                        <FiX />
                    </button>
                ) : undefined}
                value={query}
                onValueChange={value => {
                    setQuery(value)
                    setOpen(value.trim().length >= 2)
                }}
                onFocus={() => {
                    if (query.trim().length >= 2) setOpen(true)
                }}
                onKeyDown={handleKeyDown}
            />

            {showDropdown && (
                <div
                    role="listbox"
                    className="absolute left-0 right-0 top-full mt-2 z-30 rounded-xl border border-[--border] bg-[--paper] shadow-2xl overflow-hidden"
                >
                    <div className="max-h-96 overflow-y-auto divide-y divide-[--border]/50">
                        {(isLoading || isFetching || query.trim() !== debouncedQuery) && results.length === 0 && (
                            <div className="px-4 py-3 text-sm text-[--muted]">
                                Searching...
                            </div>
                        )}
                        {!isLoading && !isFetching && query.trim() === debouncedQuery && results.length === 0 && (
                            <div className="px-4 py-3 text-sm text-[--muted]">
                                No matching anime found
                            </div>
                        )}
                        {results.map((media, index) => {
                            const primaryTitle = media.title?.userPreferred || media.title?.english || media.title?.romaji || `Anime #${media.id}`
                            const secondaryTitle = media.title?.english && media.title.english !== primaryTitle
                                ? media.title.english
                                : (media.title?.romaji && media.title.romaji !== primaryTitle ? media.title.romaji : null)
                            const year = media.seasonYear || media.startDate?.year
                            const format = media.format?.replaceAll("_", " ")
                            const meta = [
                                format,
                                year ? String(year) : null,
                                media.episodes ? `${media.episodes} eps` : null,
                                media.meanScore ? `${media.meanScore}%` : null,
                            ].filter(Boolean).join(" · ")
                            const cover = media.coverImage?.medium || media.coverImage?.large

                            return (
                                <button
                                    key={media.id}
                                    type="button"
                                    role="option"
                                    aria-selected={index === activeIndex}
                                    onMouseEnter={() => setActiveIndex(index)}
                                    onClick={() => navigateToEntry(media.id)}
                                    className={cn(
                                        "w-full flex items-center gap-3 px-3 py-2 text-left transition cursor-pointer",
                                        index === activeIndex ? "bg-white/10" : "hover:bg-white/5",
                                    )}
                                >
                                    {cover ? (
                                        <SeaImage
                                            src={cover}
                                            alt={primaryTitle}
                                            width={40}
                                            height={56}
                                            className="w-10 h-14 object-cover rounded flex-none bg-black/20"
                                        />
                                    ) : (
                                        <div className="w-10 h-14 rounded flex-none bg-white/5" />
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-medium text-white truncate">{primaryTitle}</p>
                                        {secondaryTitle && (
                                            <p className="text-xs text-[--muted] truncate">{secondaryTitle}</p>
                                        )}
                                        {meta && (
                                            <p className="text-xs text-[--muted] mt-0.5">{meta}</p>
                                        )}
                                    </div>
                                </button>
                            )
                        })}
                    </div>
                    <div className="border-t border-[--border] bg-black/20 px-3 py-2">
                        <button
                            type="button"
                            onClick={navigateToSearch}
                            className="w-full text-left text-xs font-medium text-indigo-300 hover:text-indigo-200 transition cursor-pointer"
                        >
                            See all results in Search for &ldquo;{query.trim()}&rdquo;
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}
