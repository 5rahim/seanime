import { describe, expect, it } from "vitest"
import { MangaReadingMode } from "./manga-chapter-reader.atoms"
import { buildMangaPaginationMap } from "./manga-pagination"

describe("buildMangaPaginationMap", () => {
    it("pairs pages sequentially when dimensions are missing", () => {
        expect(buildMangaPaginationMap(5, undefined, MangaReadingMode.DOUBLE_PAGE, 0)).toEqual({
            0: [0, 1],
            1: [2, 3],
            2: [4],
        })
    })

    it("keeps wide pages on their own", () => {
        expect(buildMangaPaginationMap(4, {
            0: { width: 1000 },
            1: { width: 1000 },
            2: { width: 3000 },
            3: { width: 1000 },
        }, MangaReadingMode.DOUBLE_PAGE, 0)).toEqual({
            0: [0, 1],
            1: [2],
            2: [3],
        })
    })

    it("respects the double page offset", () => {
        expect(buildMangaPaginationMap(4, undefined, MangaReadingMode.DOUBLE_PAGE, 1)).toEqual({
            0: [0],
            1: [1, 2],
            2: [3],
        })
    })

    it("uses single pages for paged mode", () => {
        expect(buildMangaPaginationMap(3, undefined, MangaReadingMode.PAGED, 0)).toEqual({
            0: [0],
            1: [1],
            2: [2],
        })
    })
})

/*
 * Unused for now: the chapter list no longer auto-jumps to the current chapter.
 * Kept for a possible future "resume at current chapter" feature.
 */
/*
describe("getTargetChapterNumber", () => {
    it("uses the current unread chapter", () => {
        expect(getTargetChapterNumber({ progress: 10, selectedChapterNumber: 11, firstUnreadChapterNumber: 11 })).toBe(11)
    })

    it("moves to the next unread chapter after finishing the current one", () => {
        expect(getTargetChapterNumber({ progress: 10, selectedChapterNumber: 10, firstUnreadChapterNumber: 11 })).toBe(11)
    })

    it("falls back to the last selected chapter when everything is read", () => {
        expect(getTargetChapterNumber({ progress: 10, selectedChapterNumber: 10, firstUnreadChapterNumber: undefined })).toBe(10)
    })

    it("falls back to the first unread chapter when nothing has been read", () => {
        expect(getTargetChapterNumber({ progress: 0, selectedChapterNumber: undefined, firstUnreadChapterNumber: 1 })).toBe(1)
    })
})

describe("getChapterListPageIndex", () => {
    it("finds the page containing the target chapter", () => {
        expect(getChapterListPageIndex({
            chapterNumbers: [5, 4, 3, 2, 1],
            targetChapterNumber: 2,
            pageSize: 2,
        })).toBe(1)
    })

    it("uses the first page when the target chapter is missing", () => {
        expect(getChapterListPageIndex({
            chapterNumbers: [5, 4, 3],
            targetChapterNumber: 1,
            pageSize: 2,
        })).toBe(0)
    })
})
*/
