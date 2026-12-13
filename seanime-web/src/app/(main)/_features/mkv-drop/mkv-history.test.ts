import { describe, expect, it } from "vitest"
import { checkpoint, droppedRecord, isDroppedMkv, mkvPlayback, saveRecord, timestamp } from "./mkv-history"

const file = { name: "Episode 01.MKV", size: 100, lastModified: 99 } as File
const first = droppedRecord("C:/Anime/Episode 01.MKV", file, [])
const saved = { ...checkpoint(first, 125.4, 1400), media: { id: 9 }, episode: 3, bookmark: 42 }

describe("local MKV playback", () => {
    it("restores the matched episode and position from serialized storage", () => {
        const rows = JSON.parse(JSON.stringify([saved]))
        const info = mkvPlayback(droppedRecord(first.path, file, rows))
        expect(isDroppedMkv(info)).toBe(true)
        expect(info.playbackUri).toBe(first.path)
        expect(info.media?.id).toBe(9)
        expect(info.episode?.progressNumber).toBe(3)
        expect(info.initialState?.currentTime).toBe(125.4)
    })
    it("does not conflate equal filenames or replacements at the same path", () => {
        expect(droppedRecord("D:/Episode 01.MKV", file, [saved]).position).toBe(0)
        expect(droppedRecord(first.path, { ...file, lastModified: 101 }, [saved])).toEqual({ ...first, modified: 101 })
        expect(saveRecord([first], saved)).toEqual([saved])
    })
    it("keeps a manual bookmark after further progress and completion", () => {
        const done = checkpoint(saved, 1399, 1400, true)
        expect(done.watched).toBe(true)
        expect(mkvPlayback(done).initialState?.currentTime).toBe(0)
        expect(mkvPlayback(done, done.bookmark).initialState?.currentTime).toBe(42)
    })
    it("rejects transient zero/invalid samples and out-of-range restores", () => {
        expect(checkpoint(saved, 0, 1400)).toBe(saved)
        expect(checkpoint(saved, 1, NaN)).toBe(saved)
        expect(mkvPlayback(saved, 1500).initialState?.currentTime).toBe(0)
        expect(timestamp(3661.8)).toBe("01:01:01")
    })
})
