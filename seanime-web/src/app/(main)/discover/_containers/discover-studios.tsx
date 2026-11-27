import { AL_MediaSort, AL_StudioSearch_Page_Studios } from "@/api/generated/types"
import { useAnilistStudioCatalog, useAnilistStudioSearch } from "@/api/hooks/anilist.hooks"
import { DiscoverCatalogResults, DiscoverCatalogSort } from "@/app/(main)/discover/_components/discover-catalog-results"
import { Button } from "@/components/ui/button"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { TextInput } from "@/components/ui/text-input"
import React from "react"
import { useDebounce } from "use-debounce"

export function DiscoverStudios() {
    const [name, setName] = React.useState("")
    const [search] = useDebounce(name.trim(), 350)
    const [studio, setStudio] = React.useState<AL_StudioSearch_Page_Studios>()
    const isSearching = !studio && Array.from(name.trim()).length >= 2
    const isTyping = name.trim() !== search
    const query = useAnilistStudioSearch({ search }, isSearching && !isTyping)
    const studios = query.data?.Page?.studios?.filter(Boolean) ?? []

    return <>
        <h1 className="text-2xl font-semibold">Studios</h1>
        {studio ? (
            <>
                <div className="flex flex-wrap items-center gap-4">
                    <h2>{studio.name}</h2>
                    <Button intent="gray-outline" size="sm" onClick={() => setStudio(undefined)}>Change studio</Button>
                </div>
                <StudioCatalog key={studio.id} studio={studio} />
            </>
        ) : (
            <div className="max-w-xl space-y-4">
                <TextInput label="Studio name" placeholder="Search by name" value={name} onValueChange={setName} maxLength={100} />
                {isSearching && (isTyping || query.isLoading) && <LoadingSpinner />}
                {isSearching && !isTyping && query.isError && <div role="alert" className="flex items-center gap-4">
                    <p>Couldn’t search studios.</p>
                    <Button intent="gray-outline" onClick={() => void query.refetch()}>Retry</Button>
                </div>}
                {isSearching && !isTyping && query.isSuccess && (studios.length > 0 ? (
                    <ul className="divide-y divide-[--border] rounded-lg border">
                        {studios.map(result => <li key={result.id}>
                            <button type="button" onClick={() => setStudio(result)}
                                className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-white/5 focus-visible:bg-white/5">
                                <span className="font-medium">{result.name}</span>
                                <span className="text-sm text-[--muted]">{result.isAnimationStudio ? "Animation studio" : "Production company"}</span>
                            </button>
                        </li>)}
                    </ul>
                ) : <p className="text-[--muted]">No studios match that name.</p>)}
            </div>
        )}
    </>
}

function StudioCatalog({ studio }: { studio: AL_StudioSearch_Page_Studios }) {
    const [sort, setSort] = React.useState<AL_MediaSort>("POPULARITY_DESC")
    const [mainOnly, setMainOnly] = React.useState(studio.isAnimationStudio)
    const [page, setPage] = React.useState(1)
    const query = useAnilistStudioCatalog({ id: studio.id, page, sort: [sort, "ID"], mainOnly })
    const media = query.data?.Studio?.media

    return <>
        <div className="flex flex-wrap items-end gap-4">
            <DiscoverCatalogSort sort={sort} onChange={value => {
                setSort(value)
                setPage(1)
            }} />
            <label className="flex min-h-10 items-center gap-2 text-sm">
                <input type="checkbox" checked={mainOnly} onChange={event => {
                    setMainOnly(event.target.checked)
                    setPage(1)
                }} />
                Main studio credits only
            </label>
        </div>
        <DiscoverCatalogResults
            media={media?.nodes?.filter(Boolean) ?? []}
            page={page}
            hasNextPage={media?.pageInfo?.hasNextPage}
            onPageChange={setPage}
            isLoading={query.isLoading}
            isError={query.isError}
            onRetry={() => void query.refetch()}
            emptyMessage="No visible anime credits on this page."
        />
    </>
}
