import { describe, expect, it } from "vitest"
import { suggestMkvMatch } from "./mkv-match-filename"

describe("suggestMkvMatch", () => {
    it.each([
        ["[SubsPlease] Dandadan - 07 (1080p) [36A847DA].mkv", { title: "Dandadan", episode: 7 }],
        ["[Group] One Piece - 1125v2 [1080p HEVC][ABCDEF01].MKV", { title: "One Piece", episode: 1125 }],
        ["Frieren.Beyond.Journey's.End.Episode.28.1080p.WEBRip.mkv", { title: "Frieren Beyond Journey's End", episode: 28 }],
        ["Dandadan.S02E03.1080p.mkv", { title: "Dandadan Season 2", episode: 3 }],
        ["Dandadan S01 E08 [1080p].mkv", { title: "Dandadan", episode: 8 }],
        ["[Group] Dandadan 07 [ABCDEF01].mkv", { title: "Dandadan", episode: 7 }],
        ["86 [1080p].mkv", { title: "86" }],
        ["Akira 1988 [1080p].mkv", { title: "Akira 1988" }],
        ["[Group] Akira [1080p].mkv", { title: "Akira" }],
        ["[Group] Fate_stay night - 04 [BD].mkv", { title: "Fate stay night", episode: 4 }],
    ])("extracts a search title and episode from %s", (filename, expected) => {
        expect(suggestMkvMatch(filename)).toEqual(expected)
    })
})
