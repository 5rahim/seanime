import { AL_AnimeCollection } from "@/api/generated/types"
import { describe, expect, it } from "vitest"
import {
    buildCustomListsMutationPayload,
    getMediaCustomLists,
    hasCustomListName,
    mergeCustomListNames,
    toggleCustomListName,
} from "./custom-lists"

function makeCollection(lists: Array<{ name: string; isCustomList: boolean; mediaIds: number[] }>): AL_AnimeCollection {
    return {
        MediaListCollection: {
            lists: lists.map(list => ({
                name: list.name,
                isCustomList: list.isCustomList,
                entries: list.mediaIds.map(id => ({
                    id: id * 10,
                    media: { id },
                })),
            })),
        },
    } as unknown as AL_AnimeCollection
}

describe("custom-lists helpers", () => {
    it("checks duplicate names without changing their capitalization", () => {
        expect(hasCustomListName(["Backlog"], "  BACKLOG  ")).toBe(true)
        expect(hasCustomListName(["Backlog"], "Backlog 2")).toBe(false)
        expect(hasCustomListName([], "First list")).toBe(false)
    })

    it("getMediaCustomLists finds all custom lists for mediaId and ignores standard lists", () => {
        const collection = makeCollection([
            { name: "Watching", isCustomList: false, mediaIds: [101] },
            { name: "Recommendations", isCustomList: true, mediaIds: [101, 202] },
            { name: "Backlog", isCustomList: true, mediaIds: [101] },
            { name: "Rewatch", isCustomList: true, mediaIds: [999] },
        ])

        expect(getMediaCustomLists(collection, 101)).toEqual(["Recommendations", "Backlog"])
        expect(getMediaCustomLists(collection, 555)).toEqual([])
        expect(getMediaCustomLists(undefined, 101)).toEqual([])
    })

    it("mergeCustomListNames keeps empty viewer custom lists and deduplicates collection lists", () => {
        const collection = makeCollection([
            { name: "Completed", isCustomList: false, mediaIds: [101] },
            { name: "Backlog", isCustomList: true, mediaIds: [101] },
            { name: "Favorites Extra", isCustomList: true, mediaIds: [202] },
        ])

        expect(mergeCustomListNames(["Recommendations", "Backlog"], collection)).toEqual([
            "Recommendations",
            "Backlog",
            "Favorites Extra",
        ])
    })

    it("toggleCustomListName adds, removes, and empties cleanly", () => {
        expect(toggleCustomListName([], "Backlog")).toEqual(["Backlog"])
        expect(toggleCustomListName(["Backlog", "Recommendations"], "Backlog")).toEqual(["Recommendations"])
        expect(toggleCustomListName(["Backlog"], "Backlog")).toEqual([])
    })

    it("buildCustomListsMutationPayload sets PLANNING only when adding a show not yet on AniList", () => {
        const addUnlisted = buildCustomListsMutationPayload({
            mediaId: 42,
            currentLists: [],
            listName: "Backlog",
            hasExistingEntry: false,
        })
        expect(addUnlisted.added).toBe(true)
        expect(addUnlisted.autoAddedToPlanning).toBe(true)
        expect(addUnlisted.payload).toEqual({
            mediaId: 42,
            customLists: ["Backlog"],
            status: "PLANNING",
            type: "anime",
        })

        const addExisting = buildCustomListsMutationPayload({
            mediaId: 42,
            currentLists: [],
            listName: "Recommendations",
            hasExistingEntry: true,
        })
        expect(addExisting.added).toBe(true)
        expect(addExisting.autoAddedToPlanning).toBe(false)
        expect(addExisting.payload.status).toBeUndefined()

        const removeLast = buildCustomListsMutationPayload({
            mediaId: 42,
            currentLists: ["Backlog"],
            listName: "Backlog",
            hasExistingEntry: true,
        })
        expect(removeLast.added).toBe(false)
        expect(removeLast.autoAddedToPlanning).toBe(false)
        expect(removeLast.payload).toEqual({
            mediaId: 42,
            customLists: [],
            status: undefined,
            type: "anime",
        })
    })
})
