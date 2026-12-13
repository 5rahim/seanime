import { AL_StudioSearch_Page_Studios } from "@/api/generated/types"
import { useAnilistStudioCatalog, useStudioDirectory } from "@/api/hooks/anilist.hooks"
import { DiscoverCatalogResults, DiscoverCatalogSort } from "@/app/(main)/discover/_components/discover-catalog-results"
import { SeaLink } from "@/components/shared/sea-link"
import { Button } from "@/components/ui/button"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { Select } from "@/components/ui/select"
import { TextInput } from "@/components/ui/text-input"
import { hideAdultStudiosAtom, hideChineseStudiosAtom, studioCatalogSortAtom, studioDirectorySortAtom, type StudioDirectorySort } from "@/app/(main)/discover/_lib/discover.atoms"
import { useAtom } from "jotai/react"
import React from "react"
import logoIndex from "../_lib/studio-logos.json"

const sorts = [
    { value: "favourites", label: "Most favorited" },
    { value: "animeCount", label: "Number of anime" },
    { value: "recent", label: "Recent release" },
]
const letters = ["All", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"]
const pageSize = 50
const searchable = (s: string) => s.normalize("NFKD").replace(/[\p{M}\p{P}\s]/gu, "").toLowerCase()
// MyAnimeList company logos and native names, matched by unique normalized name.
const logos: Record<string, string[]> = logoIndex

function StudioLogo({ id, name }: { id: number, name: string }) {
    const [failed, setFailed] = React.useState(false)
    const url = logos[id]?.[0]
    return <span aria-hidden="true" className={`flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md ${url && !failed ? "bg-white" : "bg-gray-800 text-gray-400"}`}>
        {url && !failed ? <img src={url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
            onError={() => setFailed(true)} className="h-full w-full object-contain" /> : Array.from(name).slice(0, 2).join("").toUpperCase()}
    </span>
}

function Titles({ items }: { items?: { id: number, title: string }[] }) {
    if (!items?.length) return <span className="text-[--muted]">—</span>
    return <ul className="space-y-1">{items.map(anime => <li key={anime.id}>
        <SeaLink href={`/entry?id=${anime.id}`} title={anime.title} className="block truncate text-sm text-indigo-300 hover:underline">{anime.title}</SeaLink>
    </li>)}</ul>
}

type DiscoverStudiosProps = {
    studio?: AL_StudioSearch_Page_Studios
    onSelectStudio: (studio?: AL_StudioSearch_Page_Studios) => void
}

export function DiscoverStudios({ studio, onSelectStudio }: DiscoverStudiosProps) {
    const [name, setName] = React.useState("")
    const [sort, setSort] = useAtom(studioDirectorySortAtom)
    const [letter, setLetter] = React.useState("All")
    const [hideChinese, setHideChinese] = useAtom(hideChineseStudiosAtom)
    const [hideAdult, setHideAdult] = useAtom(hideAdultStudiosAtom)
    const [page, setPage] = React.useState(1)
    const top = React.useRef<HTMLDivElement>(null)
    const query = useStudioDirectory()
    const rows = React.useMemo(() => {
        const term = searchable(name)
        return (query.data?.studios ?? []).filter(row => {
            if ((hideChinese && row.mostlyChinese) || (hideAdult && row.mostlyAdult)) return false
            const normalized = searchable(row.name)
            const first = normalized.charAt(0).toUpperCase()
            return normalized.includes(term) && (letter === "All" || (letter === "#" ? !/^[A-Z]$/.test(first) : first === letter))
        }).sort((a, b) => {
            const order = sort === "recent" ? b.recent.localeCompare(a.recent)
                : sort === "animeCount" ? b.animeCount - a.animeCount : b.favourites - a.favourites
            return order || a.name.localeCompare(b.name) || a.id - b.id
        })
    }, [query.data?.studios, name, sort, letter, hideChinese, hideAdult])
    const pages = Math.ceil(rows.length / pageSize)
    const current = Math.min(page, pages || 1)
    function changePage(next: number) {
        setPage(next)
        top.current?.scrollIntoView({ block: "start" })
    }
    return <>
        <h1 className="text-2xl font-semibold">Studios</h1>
        {studio ? <>
            <div className="flex flex-wrap items-center gap-4">
                <h2>{studio.name}</h2>
                <Button intent="gray-outline" size="sm" onClick={() => onSelectStudio(undefined)}>Change studio</Button>
            </div>
            <StudioCatalog key={studio.id} studio={studio} />
        </> : <div ref={top} className="space-y-4 scroll-mt-20">
            <nav aria-label="Studio initials" className="flex flex-wrap justify-center gap-0.5 border-y border-[--border] py-2">
                {letters.map(initial => <button type="button" key={initial} aria-pressed={letter === initial}
                    onClick={() => { setLetter(initial); setPage(1) }}
                    className={`min-w-7 rounded px-1.5 py-1 text-sm ${letter === initial ? "bg-indigo-500/25 text-indigo-200" : "text-[--muted] hover:bg-white/5 hover:text-white"}`}>{initial}</button>)}
            </nav>
            <div className="flex flex-wrap items-end gap-4">
                <TextInput label="Studio name" placeholder="Search by name" value={name}
                    onValueChange={value => { setName(value); setPage(1) }} maxLength={100} />
                <Select name="Sort studios by" label="Sort studios by" options={sorts} value={sort}
                    onValueChange={value => { setSort(value as StudioDirectorySort); setPage(1) }} />
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                <label className="flex items-center gap-2" title="Hide studios whose credited anime with a known origin are mostly from China">
                    <input type="checkbox" checked={hideChinese} onChange={event => { setHideChinese(event.target.checked); setPage(1) }} />
                    Hide Chinese studios
                </label>
                <label className="flex items-center gap-2" title="Hide studios whose credited anime are mostly marked adult on AniList">
                    <input type="checkbox" checked={hideAdult} onChange={event => { setHideAdult(event.target.checked); setPage(1) }} />
                    Hide H-anime studios
                </label>
            </div>
            {(query.isError || query.data?.failed) && <div role="alert" className="flex items-center gap-3">
                <span>Couldn’t refresh the studio directory. Try again in a minute.</span>
                <Button intent="gray-outline" onClick={() => void query.refetch()}>Retry</Button>
            </div>}
            {query.isLoading && <LoadingSpinner />}
            {query.data?.building && <p role="status">Updating studio rankings · {query.data.completed.toLocaleString()} studios checked</p>}
            {query.data?.studios && <>
                <p aria-live="polite" className="text-sm text-[--muted]">{rows.length.toLocaleString()} {rows.length === 1 ? "studio" : "studios"}</p>
                {rows.length ? <div className="overflow-x-auto rounded-lg border border-[--border]">
                    <table aria-label="Studio rankings" className="w-full min-w-[58rem] table-fixed text-left text-sm">
                        <thead className="bg-gray-800 text-xs text-gray-200"><tr>
                            <th scope="col" className="w-[5%] px-2 py-3 text-center">Rank</th>
                            <th scope="col" className="w-[23%] px-3">Studio</th>
                            <th scope="col" aria-sort={sort === "animeCount" ? "descending" : undefined} className="w-[10%] px-2 text-center">Number of anime</th>
                            <th scope="col" className="w-[19%] px-3">Popular anime</th>
                            <th scope="col" className="w-[19%] px-3">Top-scored anime</th>
                            <th scope="col" aria-sort={sort === "recent" ? "descending" : undefined} className="w-[13%] px-2 text-center">Recent release</th>
                            <th scope="col" aria-sort={sort === "favourites" ? "descending" : undefined} className="w-[11%] px-3 text-right">Favorites</th>
                        </tr></thead>
                        <tbody className="divide-y divide-[--border]">{rows.slice((current - 1) * pageSize, current * pageSize).map((row, index) =>
                            <tr key={row.id} className="even:bg-white/[.025] hover:bg-white/[.04]">
                                <td className="px-2 text-center text-lg font-semibold tabular-nums text-[--muted]">{(current - 1) * pageSize + index + 1}</td>
                                <td className="px-3 py-3"><button type="button" aria-label={row.name} onClick={() => onSelectStudio(row)}
                                    className="flex w-full items-center gap-3 text-left hover:text-indigo-300">
                                    <StudioLogo id={row.id} name={row.name} />
                                    <span className="min-w-0"><span className="block break-words font-semibold">{row.name}</span>
                                        {logos[row.id]?.[1] && logos[row.id][1] !== row.name && <span className="block text-xs text-[--muted]">{logos[row.id][1]}</span>}
                                    </span>
                                </button></td>
                                <td className="px-2 text-center tabular-nums">{row.animeCount.toLocaleString()}</td>
                                <td className="px-3"><Titles items={row.popular} /></td>
                                <td className="px-3"><Titles items={row.topScored} /></td>
                                <td className="px-2 text-center tabular-nums">{row.recent || "—"}</td>
                                <td className="px-3 text-right tabular-nums">{row.favourites.toLocaleString()}</td>
                            </tr>)}</tbody>
                    </table>
                </div> : <p>No studios match these filters.</p>}
                {pages > 1 && <nav aria-label="Studio directory pages" className="flex items-center justify-center gap-4">
                    <Button intent="gray-outline" disabled={current === 1} onClick={() => changePage(current - 1)}>Previous</Button>
                    <span>Page {current} of {pages}</span>
                    <Button intent="gray-outline" disabled={current === pages} onClick={() => changePage(current + 1)}>Next</Button>
                </nav>}
            </>}
        </div>}
    </>
}


function StudioCatalog({ studio }: { studio: AL_StudioSearch_Page_Studios }) {
    const [sort, setSort] = useAtom(studioCatalogSortAtom)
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
