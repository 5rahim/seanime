import { createContext, useContext } from "react"

export const DISCOVER_ORIGINS = [
    { value: "all", label: "All origins" },
    { value: "exclude-cn", label: "Exclude donghua" },
    { value: "JP", label: "Japan" },
    { value: "CN", label: "China (donghua)" },
] as const

export type DiscoverOrigin = typeof DISCOVER_ORIGINS[number]["value"]

export const DiscoverOriginContext = createContext<DiscoverOrigin | undefined>(undefined)

export function useDiscoverOriginVariables() {
    return animeOriginVariables(useContext(DiscoverOriginContext))
}

export function animeOriginVariables(origin: DiscoverOrigin | undefined) {
    if (origin === "exclude-cn") return { countryOfOriginNotIn: ["CN"] }
    if (origin === "JP" || origin === "CN") return { countryOfOrigin: origin }
    return {}
}

export function matchesDiscoverOrigin(origin: DiscoverOrigin | undefined, country: string | null | undefined) {
    if (!origin || origin === "all") return true
    if (origin === "exclude-cn") return country !== "CN"
    return country === origin
}
