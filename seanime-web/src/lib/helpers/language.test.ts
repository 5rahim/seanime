import { describe, expect, it } from "vitest"
import {
    getSubtitleTrackPreferenceScore,
    isForcedOrSignsSubtitleTrack,
    selectBestSubtitleTrack,
} from "./language"

describe("selectBestSubtitleTrack", () => {
    it("prefers full EN subs over Forced, Dubtitle, and SDH (Netflix WEB-DL layout)", () => {
        const tracks = [
            { id: 1, lang: "en", title: "Forced", forced: true },
            { id: 2, lang: "en", title: "" },
            { id: 3, lang: "en", title: "Dubtitle" },
            { id: 4, lang: "en", title: "SDH" },
        ]
        expect(selectBestSubtitleTrack(tracks)?.id).toBe(2)
    })

    it("prefers full dialogue over Signs & Songs even when Signs & Songs is marked default and forced", () => {
        const tracks = [
            { id: 1, lang: "eng", title: "Signs & Songs", default: true, forced: true },
            { id: 2, lang: "eng", title: "Full Subtitles", default: false, forced: false },
        ]
        expect(selectBestSubtitleTrack(tracks)?.id).toBe(2)
    })

    it("prefers full English track over unlabeled forced=false Signs/Songs track", () => {
        const tracks = [
            { id: 1, lang: "eng", title: "English [Signs/Songs]", default: true },
            { id: 2, lang: "eng", title: "English" },
        ]
        expect(selectBestSubtitleTrack(tracks)?.id).toBe(2)
    })

    it("does not misclassify 'Dialogue + Signs' or 'Full + Signs' as signs-only", () => {
        const tracks = [
            { id: 1, lang: "eng", title: "English (Signs & Songs)" },
            { id: 2, lang: "eng", title: "English (Dialogue + Signs)" },
        ]
        expect(isForcedOrSignsSubtitleTrack(tracks[0])).toBe(true)
        expect(isForcedOrSignsSubtitleTrack(tracks[1])).toBe(false)
        expect(selectBestSubtitleTrack(tracks)?.id).toBe(2)
    })

    it("falls back to SDH, then Dubtitle, then Forced when no plain full track exists", () => {
        expect(selectBestSubtitleTrack([
            { id: 1, lang: "en", title: "Forced", forced: true },
            { id: 2, lang: "en", title: "Dubtitle" },
            { id: 3, lang: "en", title: "SDH" },
        ])?.id).toBe(3)

        expect(selectBestSubtitleTrack([
            { id: 1, lang: "en", title: "Forced", forced: true },
            { id: 2, lang: "en", title: "Dubtitle" },
        ])?.id).toBe(2)

        expect(selectBestSubtitleTrack([
            { id: 1, lang: "en", title: "Forced", forced: true },
        ])?.id).toBe(1)
    })

    it("ranks commentary below everything else and does not treat Hindi 'HI' as hearing-impaired", () => {
        expect(getSubtitleTrackPreferenceScore({ title: "Director Commentary" }))
            .toBeLessThan(getSubtitleTrackPreferenceScore({ title: "Forced", forced: true }))
        expect(getSubtitleTrackPreferenceScore({ lang: "hi", title: "HI" }))
            .toBeGreaterThanOrEqual(100)
    })
})
