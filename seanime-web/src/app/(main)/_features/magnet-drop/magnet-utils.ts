import type { HibikeTorrent_AnimeTorrent } from "@/api/generated/types"

const MAGNET_REGEX = /magnet:\?[^\s"'<>]+/i
const BTIH_REGEX = /xt=urn:btih:([a-zA-Z0-9]+)/i

export const SORANIME_OPEN_MAGNET_EVENT = "soranime:open-magnet"

export function extractMagnetFromText(raw: string | null | undefined): string | null {
    if (!raw) return null
    const decoded = raw.replace(/&amp;/gi, "&")
    const match = decoded.match(MAGNET_REGEX)
    if (!match) return null
    const candidate = match[0].trim()
    if (!/xt=urn:/i.test(candidate)) return null
    return candidate
}

export function extractMagnetFromDataTransfer(dt: DataTransfer | null | undefined): string | null {
    if (!dt) return null

    const uriList = dt.getData("text/uri-list")
    if (uriList) {
        for (const line of uriList.split(/\r?\n/)) {
            const trimmed = line.trim()
            if (!trimmed || trimmed.startsWith("#")) continue
            const found = extractMagnetFromText(trimmed)
            if (found) return found
        }
    }

    const plain = dt.getData("text/plain")
    const fromPlain = extractMagnetFromText(plain)
    if (fromPlain) return fromPlain

    const html = dt.getData("text/html")
    const fromHtml = extractMagnetFromText(html)
    if (fromHtml) return fromHtml

    return null
}

export function hasPotentialMagnetDrag(dt: DataTransfer | null | undefined): boolean {
    if (!dt || !dt.types) return false
    const types = Array.from(dt.types)
    // Ignore file drops (local files) and require a text or URI payload.
    if (types.includes("Files")) return false
    return types.includes("text/uri-list") || types.includes("text/plain")
}

export function extractMagnetInfoHash(magnet: string): string {
    const match = magnet.match(BTIH_REGEX)
    return match ? match[1].toLowerCase() : ""
}

export function getMagnetDisplayName(magnet: string): string {
    try {
        const query = magnet.slice(magnet.indexOf("?") + 1)
        const params = new URLSearchParams(query)
        const dn = params.get("dn")?.trim()
        if (dn) return dn
    } catch {
        // Fallback below
    }
    const hash = extractMagnetInfoHash(magnet)
    if (hash) return `Magnet (${hash.slice(0, 10)}...)`
    return "Magnet torrent"
}

export function buildManualAnimeTorrentFromMagnet(magnet: string): HibikeTorrent_AnimeTorrent {
    const name = getMagnetDisplayName(magnet)
    const infoHash = extractMagnetInfoHash(magnet)
    return {
        provider: "magnet",
        name,
        date: "",
        size: 0,
        formattedSize: "",
        seeders: 0,
        leechers: 0,
        downloadCount: 0,
        link: magnet,
        downloadUrl: "",
        magnetLink: magnet,
        infoHash,
        resolution: "",
        isBatch: true,
        isBestRelease: false,
        confirmed: true,
    }
}

export function dispatchOpenMagnet(magnet: string) {
    window.dispatchEvent(new CustomEvent(SORANIME_OPEN_MAGNET_EVENT, { detail: { magnet } }))
}
