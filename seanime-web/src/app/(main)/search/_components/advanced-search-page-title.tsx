import { __advancedSearch_getValue, __advancedSearch_paramsAtom } from "@/app/(main)/search/_lib/advanced-search.atoms"
import { isTitleFilterBypassActive } from "@/app/(main)/search/_lib/search-title-bypass"
import { Badge } from "@/components/ui/badge"
import { IconButton } from "@/components/ui/button"
import { useAtom } from "jotai/react"
import capitalize from "lodash/capitalize"
import startCase from "lodash/startCase"
import React from "react"
import { LuX } from "react-icons/lu"

export function AdvancedSearchPageTitle() {

    const [params, setParams] = useAtom(__advancedSearch_paramsAtom)
    const hasTitle = Boolean(params.title && params.title.trim().length > 0)
    const bypassActive = isTitleFilterBypassActive(params)

    const title = React.useMemo(() => {
        let str = ""
        if (params.title && params.title.length > 0) {
            str += startCase(params.title)
            return str
        }
        // if (!!__advancedSearch_getValue(params.genre)) str += params.genre?.join(", ") || ""
        if (__advancedSearch_getValue(params.sorting)?.includes("SCORE_DESC")) str += "Highest rated"
        if (__advancedSearch_getValue(params.sorting)?.includes("TRENDING_DESC")) str += "Trending"
        if (__advancedSearch_getValue(params.sorting)?.includes("POPULARITY_DESC")) str += "Popular"
        if (__advancedSearch_getValue(params.sorting)?.includes("START_DATE_DESC")) str += "Latest"
        if (__advancedSearch_getValue(params.sorting)?.includes("EPISODES_DESC")) str += "Most episodes"
        if (__advancedSearch_getValue(params.sorting)?.includes("CHAPTERS_DESC")) str += "Most chapters"
        if (!!__advancedSearch_getValue(params.genre)) str += ` ${params.genre?.join(", ")}`
        if (!str) str += "Highest rated"
        if (params.type === "anime") str += " shows"
        else str += " manga"
        if (params.season || params.year) str += " from"
        if (params.season) str += ` ${capitalize(params.season)}`
        if (params.year) str += ` ${params.year}`
        if (!!str) return str
        return params.type === "anime" ? "Most liked shows" : "Most liked manga"
    }, [params.title, params.genre, params.sorting, params.type, params.season, params.year])

    const handleClearTitle = React.useCallback(() => {
        setParams(draft => {
            draft.title = null
            draft.titleBypassFilters = false
        })
    }, [setParams])

    return (
        <div
            data-advanced-search-page-title-container
            className="flex items-center justify-center xl:justify-start gap-2 flex-wrap"
        >
            <h2 data-advanced-search-page-title className="line-clamp-2">{title}</h2>
            {hasTitle && (
                <IconButton
                    data-advanced-search-clear-title-button
                    aria-label="Clear title search"
                    title="Clear title search"
                    icon={<LuX />}
                    intent="gray-subtle"
                    size="sm"
                    rounded
                    onClick={handleClearTitle}
                />
            )}
            {bypassActive && (
                <Badge size="sm" intent="gray" data-advanced-search-bypass-badge>
                    All filters bypassed
                </Badge>
            )}
        </div>
    )
}
