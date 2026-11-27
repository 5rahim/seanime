import { AL_MediaSort } from "@/api/generated/types"
import { useAnilistListAnime } from "@/api/hooks/anilist.hooks"
import { DiscoverCatalogResults, DiscoverCatalogSort } from "@/app/(main)/discover/_components/discover-catalog-results"
import { TextInput } from "@/components/ui/text-input"
import React from "react"
import { useDebounce } from "use-debounce"

export function DiscoverDonghua() {
    const [title, setTitle] = React.useState("")
    const [search] = useDebounce(title.trim(), 350)
    const [sort, setSort] = React.useState<AL_MediaSort>("TRENDING_DESC")
    const [page, setPage] = React.useState(1)
    const isTyping = title.trim() !== search
    const query = useAnilistListAnime({
        countryOfOrigin: "CN",
        search: search || undefined,
        page,
        perPage: 24,
        isAdult: false,
        sort: search ? ["SEARCH_MATCH", sort, "ID"] : [sort, "ID"],
    }, !isTyping)

    return <>
        <h1 className="text-2xl font-semibold">Donghua</h1>
        <div className="grid max-w-2xl grid-cols-1 items-end gap-4 sm:grid-cols-[2fr_1fr]">
            <TextInput label="Title" placeholder="Search Chinese animation" value={title} onValueChange={value => {
                setTitle(value)
                setPage(1)
            }} />
            <DiscoverCatalogSort sort={sort} onChange={value => {
                setSort(value)
                setPage(1)
            }} />
        </div>
        <DiscoverCatalogResults
            media={query.data?.Page?.media?.filter(Boolean) ?? []}
            page={page}
            hasNextPage={query.data?.Page?.pageInfo?.hasNextPage}
            onPageChange={setPage}
            isLoading={isTyping || query.isLoading}
            isError={query.isError}
            onRetry={() => void query.refetch()}
            emptyMessage="No donghua match these filters."
        />
    </>
}
