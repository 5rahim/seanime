import type { AL_MediaSort } from "@/api/generated/types"
import { discoverTabSchema } from "@/routes/_main/discover"
import type { DiscoverTab } from "@/routes/_main/discover"
import { atom, useAtomValue } from "jotai"
import { atomWithStorage } from "jotai/utils"
import { DiscoverOrigin } from "./discover-origin"

export const __discord_pageTypeAtom = atom<"anime" | "schedule" | "manga">("anime")
export const discoverOriginAtom = atomWithStorage<DiscoverOrigin>("soranime-discover-origin", "all")
export const lastDiscoverTabAtom = atomWithStorage<DiscoverTab>("soranime-discover-last-tab", "anime", undefined, { getOnInit: true })
export const studioCatalogSortAtom = atomWithStorage<AL_MediaSort>("soranime-studio-catalog-sort", "POPULARITY_DESC", undefined, { getOnInit: true })

export type StudioDirectorySort = "favourites" | "animeCount" | "recent"
export const studioDirectorySortAtom = atomWithStorage<StudioDirectorySort>("soranime-studio-directory-sort", "favourites", undefined, { getOnInit: true })
export const hideChineseStudiosAtom = atomWithStorage("soranime-hide-chinese-studios", false, undefined, { getOnInit: true })
export const hideAdultStudiosAtom = atomWithStorage("soranime-hide-adult-studios", false, undefined, { getOnInit: true })

export function useDiscoverHref(mangaEnabled?: boolean) {
    const lastTab = discoverTabSchema.safeParse(useAtomValue(lastDiscoverTabAtom))
    const tab = lastTab.success ? lastTab.data : "anime"
    return `/discover?type=${tab === "manga" && !mangaEnabled ? "anime" : tab}`
}
