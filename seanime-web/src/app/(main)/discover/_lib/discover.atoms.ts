import { atom } from "jotai"
import { atomWithStorage } from "jotai/utils"
import { DiscoverOrigin } from "./discover-origin"

export const __discord_pageTypeAtom = atom<"anime" | "schedule" | "manga">("anime")
export const discoverOriginAtom = atomWithStorage<DiscoverOrigin>("soranime-discover-origin", "all")
