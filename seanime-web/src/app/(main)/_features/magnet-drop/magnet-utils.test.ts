import { describe, expect, it } from "vitest"
import {
    buildManualAnimeTorrentFromMagnet,
    extractMagnetFromText,
    extractMagnetInfoHash,
    getMagnetDisplayName,
} from "./magnet-utils"

describe("magnet-utils", () => {
    const sample = "magnet:?xt=urn:btih:ABCDEF1234567890ABCDEF1234567890ABCDEF12&dn=%5BLostYears%5D+A+Condition+Called+Love&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337"

    it("extracts magnet links from plain text and HTML-encoded attributes", () => {
        expect(extractMagnetFromText(`  ${sample}  `)).toBe(sample)
        expect(extractMagnetFromText(`<a href="${sample.replace(/&/g, "&amp;")}">Magnet</a>`)).toBe(sample)
        expect(extractMagnetFromText("https://nyaa.si/view/12345")).toBeNull()
        expect(extractMagnetFromText("magnet:?dn=NoHash")).toBeNull()
    })

    it("parses display name and infoHash cleanly", () => {
        expect(getMagnetDisplayName(sample)).toBe("[LostYears] A Condition Called Love")
        expect(extractMagnetInfoHash(sample)).toBe("abcdef1234567890abcdef1234567890abcdef12")

        const hashOnly = "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567"
        expect(getMagnetDisplayName(hashOnly)).toBe("Magnet (0123456789...)")
    })

    it("builds a manual HibikeTorrent_AnimeTorrent object for entry file selection", () => {
        const t = buildManualAnimeTorrentFromMagnet(sample)
        expect(t.magnetLink).toBe(sample)
        expect(t.infoHash).toBe("abcdef1234567890abcdef1234567890abcdef12")
        expect(t.name).toBe("[LostYears] A Condition Called Love")
        expect(t.isBatch).toBe(true)
    })
})
