import { useServerStatus } from "@/app/(main)/_hooks/use-server-status"
import { useAnilistStudioSearch } from "@/api/hooks/anilist.hooks"
import { DISCOVER_ORIGINS, DiscoverOrigin } from "@/app/(main)/discover/_lib/discover-origin"
import {
    ADVANCED_SEARCH_COUNTRIES_MANGA,
    ADVANCED_SEARCH_FORMATS,
    selectedAnimeFormats,
    ADVANCED_SEARCH_FORMATS_MANGA,
    ADVANCED_SEARCH_MEDIA_GENRES,
    ADVANCED_SEARCH_MEDIA_TAGS,
    ADVANCED_SEARCH_SEASONS,
    ADVANCED_SEARCH_SORTING,
    ADVANCED_SEARCH_SORTING_MANGA,
    ADVANCED_SEARCH_STATUS,
    ADVANCED_SEARCH_TYPE,
} from "@/app/(main)/search/_lib/advanced-search-constants"
import { __advancedSearch_paramsAtom } from "@/app/(main)/search/_lib/advanced-search.atoms"
import { ADVANCED_SEARCH_SERIES_SEASON, type SeriesSeasonFilter } from "@/app/(main)/search/_lib/search-season-filter"
import { AppLayoutStack } from "@/components/ui/app-layout"
import { IconButton } from "@/components/ui/button"
import { Combobox } from "@/components/ui/combobox"
import { cn } from "@/components/ui/core/styling"
import { Select } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { TextInput } from "@/components/ui/text-input"
import { useDebounce } from "@/hooks/use-debounce"
import { getYear } from "date-fns"
import { useAtom } from "jotai/react"
import React, { useState } from "react"
import { BiTrash, BiWorld } from "react-icons/bi"
import { FaRegStar, FaSortAmountDown } from "react-icons/fa"
import { FiSearch } from "react-icons/fi"
import { LuCalendar, LuLayers, LuLeaf } from "react-icons/lu"
import { MdOutlineBook, MdPersonalVideo } from "react-icons/md"
import { RiSignalTowerLine } from "react-icons/ri"
import { TbSwords, TbTagsFilled } from "react-icons/tb"
import { useMount } from "react-use"
import { useUpdateEffect } from "react-use"

export function AdvancedSearchOptions() {

    const serverStatus = useServerStatus()
    const [params, setParams] = useAtom(__advancedSearch_paramsAtom)

    const highlightTrash = React.useMemo(() => {
        return !(!params.title?.length &&
            (params.sorting === null || params.sorting?.[0] === "SCORE_DESC") &&
            (params.genre === null || !params.genre.length) &&
            (params.tags === null || !params.tags.length) &&
            (params.status === null || !params.status.length) &&
            params.format === null && params.season === null && params.year === null && params.isAdult === false && params.minScore === null &&
            (params.type === "anime"
                ? (!params.studio && (params.animeOrigin ?? "all") === "all" && (params.seriesSeason ?? "all") === "all" && !params.includeWatched)
                : !params.countryOfOrigin))
    }, [params])

    return (
        <AppLayoutStack data-advanced-search-options-container className="px-4 xl:px-0 space-y-3">
            <div data-advanced-search-options-header className="flex flex-col md:flex-row xl:flex-col gap-4 lg:gap-3">
                <TitleInput />
                <Select
                    className="w-full"
                    options={ADVANCED_SEARCH_TYPE}
                    value={params.type}
                    onValueChange={v => setParams(draft => {
                        if (draft.type !== v) draft.format = null
                        draft.type = v as "anime" | "manga"
                        return
                    })}
                />
                <Select
                    // label="Sorting"
                    leftAddon={
                        <FaSortAmountDown className={cn((params.sorting !== null && params.sorting?.[0] !== "SCORE_DESC") && "text-indigo-300 font-bold text-xl")} />}
                    className="w-full"
                    options={params.type === "anime" ? ADVANCED_SEARCH_SORTING : ADVANCED_SEARCH_SORTING_MANGA}
                    value={params.sorting?.[0] || "SCORE_DESC"}
                    onValueChange={v => setParams(draft => {
                        draft.sorting = [v] as any
                        return
                    })}
                />
            </div>
            <div
                data-advanced-search-options-content
                className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-1 gap-4 lg:gap-3 items-end xl:items-start"
            >
                {params.type === "anime" && <>
                    <Select
                        name="Origin" label="Origin" className="w-full"
                        options={[...DISCOVER_ORIGINS]} value={params.animeOrigin ?? "all"}
                        onValueChange={value => setParams(draft => { draft.animeOrigin = value as DiscoverOrigin })}
                    />
                    <div className="w-full space-y-2">
                        <Select
                            leftAddon={<LuLayers className={cn((params.seriesSeason ?? "all") !== "all" && "text-indigo-300 font-bold text-xl")} />}
                            name="SeriesSeason"
                            label="Series"
                            className="w-full"
                            options={ADVANCED_SEARCH_SERIES_SEASON}
                            value={params.seriesSeason ?? "all"}
                            onValueChange={value => setParams(draft => {
                                draft.seriesSeason = value as SeriesSeasonFilter
                            })}
                        />
                        {(params.seriesSeason ?? "all") !== "all" && (
                            <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={params.includeWatched}
                                    onChange={e => setParams(draft => {
                                        draft.includeWatched = e.target.checked
                                    })}
                                />
                                Include watched / completed
                            </label>
                        )}
                    </div>
                    <StudioFilter />
                </>}
                <Combobox
                    multiple
                    leftAddon={<TbSwords className={cn((params.genre !== null && !!params.genre.length) && "text-indigo-300 font-bold text-xl")} />}
                    emptyMessage="No options found"
                    label="Genre" placeholder="All genres" className="w-full"
                    options={ADVANCED_SEARCH_MEDIA_GENRES.map(genre => ({ value: genre, label: genre, textValue: genre }))}
                    value={params.genre ? params.genre : []}
                    onValueChange={v => setParams(draft => {
                        draft.genre = v
                        return
                    })}
                    fieldLabelClass="hidden"
                />
                <Combobox
                    multiple
                    leftAddon={<TbTagsFilled className={cn((params.tags !== null && !!params.tags.length) && "text-indigo-300 font-bold text-xl")} />}
                    emptyMessage="No options found"
                    label="Tags" placeholder="All tags" className="w-full"
                    options={ADVANCED_SEARCH_MEDIA_TAGS
                        .filter(tag => {
                            if (params.isAdult && serverStatus?.settings?.anilist?.enableAdultContent) {
                                return true
                            }
                            return tag.isAdult === false
                        })
                        .map(tag => ({ value: tag.name, label: tag.name, textValue: tag.name }))}
                    value={params.tags ? params.tags : []}
                    onValueChange={v => setParams(draft => {
                        draft.tags = v
                        return
                    })}
                    fieldLabelClass="hidden"
                    data-advanced-search-options-tags
                />
                {params.type === "anime" && <Combobox
                    multiple
                    leftAddon={<MdPersonalVideo className={cn(params.format && "text-indigo-300 font-bold text-xl")} />}
                    label="Format" aria-label="Format" placeholder="All formats" className="w-full"
                    options={[{ value: "all", label: "All formats" }, ...ADVANCED_SEARCH_FORMATS].map(option => ({
                        ...option, textValue: option.label,
                    }))}
                    emptyMessage="No matching formats"
                    value={selectedAnimeFormats(params.format)}
                    onValueChange={values => setParams(draft => {
                        draft.format = values.includes("all") ? null : selectedAnimeFormats(values.join(",")).join(",") || null
                    })}
                    fieldLabelClass="hidden"
                />}
                {params.type === "manga" && <Select
                    leftAddon={
                        <BiWorld className={cn((params.countryOfOrigin !== null && !!params.countryOfOrigin) && "text-indigo-300 font-bold text-xl")} />}
                    label="Format" placeholder="All countries" className="w-full"
                    options={ADVANCED_SEARCH_COUNTRIES_MANGA}
                    value={params.countryOfOrigin || ""}
                    onValueChange={v => setParams(draft => {
                        draft.countryOfOrigin = v as any
                        return
                    })}
                    fieldLabelClass="hidden"
                />}
                {params.type === "manga" && <Select
                    leftAddon={<MdOutlineBook className={cn((params.format !== null && !!params.format) && "text-indigo-300 font-bold text-xl")} />}
                    label="Format" placeholder="All formats" className="w-full"
                    options={ADVANCED_SEARCH_FORMATS_MANGA}
                    value={params.format || ""}
                    onValueChange={v => setParams(draft => {
                        draft.format = v as any
                        return
                    })}
                    fieldLabelClass="hidden"
                />}
                {params.type === "anime" && <Select
                    leftAddon={<LuLeaf className={cn((params.season !== null && !!params.season) && "text-indigo-300 font-bold text-xl")} />}
                    placeholder="All seasons" className="w-full"
                    options={ADVANCED_SEARCH_SEASONS.map(season => ({ value: season.toUpperCase(), label: season }))}
                    value={params.season || ""}
                    onValueChange={v => setParams(draft => {
                        draft.season = v as any
                        return
                    })}
                    fieldLabelClass="hidden"
                />}
                <Select
                    leftAddon={<LuCalendar className={cn((params.year !== null && !!params.year) && "text-indigo-300 font-bold text-xl")} />}
                    label="Year" placeholder="Timeless" className="w-full"
                    options={[...Array(70)].map((v, idx) => getYear(new Date()) - idx + 2).map(year => ({
                        value: String(year),
                        label: String(year),
                    }))}
                    value={params.year || ""}
                    onValueChange={v => setParams(draft => {
                        draft.year = v as any
                        return
                    })}
                    fieldLabelClass="hidden"
                />
                <Select
                    leftAddon={
                        <RiSignalTowerLine className={cn((params.status !== null && !!params.status.length) && "text-indigo-300 font-bold text-xl")} />}
                    label="Status" placeholder="All statuses" className="w-full"
                    options={ADVANCED_SEARCH_STATUS}
                    value={params.status?.[0] || ""}
                    onValueChange={v => setParams(draft => {
                        draft.status = [v] as any
                        return
                    })}
                    fieldLabelClass="hidden"
                />
                <Select
                    leftAddon={<FaRegStar className={cn((params.minScore !== null && !!params.minScore) && "text-indigo-300 font-bold text-xl")} />}
                    placeholder="All scores" className="w-full"
                    options={[...Array(9)].map((v, idx) => 9 - idx).map(score => ({
                        value: String(score),
                        label: String(score),
                    }))}
                    value={params.minScore || ""}
                    onValueChange={v => setParams(draft => {
                        draft.minScore = v as any
                        return
                    })}
                />
                {serverStatus?.settings?.anilist?.enableAdultContent && <Switch
                    label="Adult"
                    value={params.isAdult}
                    onValueChange={v => setParams(draft => {
                        draft.isAdult = v
                        return
                    })}
                    fieldLabelClass="hidden"
                />}
                <IconButton
                    aria-label="Clear filters"
                    icon={<BiTrash />} intent={highlightTrash ? "alert" : "gray-subtle"} className="flex-none" onClick={() => {
                    setParams(prev => ({
                        ...prev,
                        active: true,
                        title: null,
                        titleBypassFilters: false,
                        sorting: null,
                        status: null,
                        genre: null,
                        tags: null,
                        format: null,
                        season: null,
                        year: null,
                        minScore: null,
                        countryOfOrigin: null,
                        animeOrigin: "all",
                        seriesSeason: "all",
                        includeWatched: false,
                        studio: null,
                        mainStudioOnly: false,
                        // isAdult: false,
                    }))
                }}
                    disabled={!highlightTrash}
                />
            </div>

        </AppLayoutStack>
    )
}

function StudioFilter() {
    const [params, setParams] = useAtom(__advancedSearch_paramsAtom)
    const [text, setText] = useState("")
    const search = useDebounce(text.trim(), 350)
    const ready = search.length >= 2 && search.length <= 100 && search === text.trim()
    const query = useAnilistStudioSearch({ search }, ready)
    const matches = ready ? (query.data?.Page?.studios ?? []).filter(Boolean) : []
    const choices = params.studio && !matches.some(s => s.id === params.studio?.id) ? [params.studio, ...matches] : matches

    return <div className="w-full space-y-2">
        <Combobox
            label="Studio" aria-label="Studio" placeholder="Search studios"
            options={choices.map(s => ({ value: String(s.id), textValue: s.name, label: s.name }))}
            value={params.studio ? [String(params.studio.id)] : []}
            onTextChange={setText}
            onValueChange={ids => {
                const studio = choices.find(s => String(s.id) === ids[0]) ?? null
                setParams(draft => {
                    draft.studio = studio
                    draft.mainStudioOnly = studio?.isAnimationStudio ?? false
                })
                setText("")
            }}
            emptyMessage={text.trim().length < 2 ? "Enter at least two characters"
                : query.isError ? "Studio search failed"
                : !ready || query.isLoading ? "Searching…" : "No matching studios"}
        />
        {params.studio && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={params.mainStudioOnly}
                onChange={e => setParams(draft => { draft.mainStudioOnly = e.target.checked })} />
            Main studio credits only
        </label>}
    </div>
}

function TitleInput() {
    const [params, setParams] = useAtom(__advancedSearch_paramsAtom)
    const [inputValue, setInputValue] = useState(params.title || "")
    const debouncedTitle = useDebounce(inputValue, 500)

    const ref = React.useRef<HTMLInputElement | null>(null)

    useMount(() => {
        ref.current?.focus()
    })

    useUpdateEffect(() => {
        setParams(draft => {
            if (draft.titleBypassFilters && debouncedTitle.trim() === (draft.title ?? "").trim()) {
                return
            }
            draft.title = debouncedTitle || null
            if (!debouncedTitle.trim()) {
                draft.titleBypassFilters = false
            }
        })
    }, [debouncedTitle])

    useUpdateEffect(() => {
        setInputValue(params.title || "")
    }, [params.title])

    const handleValueChange = React.useCallback((v: string) => {
        setInputValue(v)
        setParams(draft => {
            if (draft.titleBypassFilters && v.trim() !== (draft.title ?? "").trim()) {
                draft.titleBypassFilters = false
            }
        })
    }, [setParams])

    const handleKeyDown = React.useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key !== "Enter") return
        e.preventDefault()
        const trimmed = e.currentTarget.value.trim()
        setParams(draft => {
            draft.title = trimmed || null
            draft.titleBypassFilters = trimmed.length > 0
        })
    }, [setParams])

    return (
        <TextInput
            ref={ref}
            leftIcon={<FiSearch />}
            placeholder="Title (Enter: all)"
            title="Type to filter current results, or press Enter to search all titles ignoring filters"
            className="w-full"
            value={inputValue}
            onValueChange={handleValueChange}
            onKeyDown={handleKeyDown}
        />
    )
}
