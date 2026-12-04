import { MangaReadingMode } from "./manga-chapter-reader.atoms"

export type MangaPageDimensions = Record<number, { width: number, height?: number }>

export function buildMangaPaginationMap(
    pageCount: number,
    pageDimensions: MangaPageDimensions | undefined,
    readingMode: string,
    doublePageOffset: number,
): Record<number, number[]> {
    const map: Record<number, number[]> = {}

    if (readingMode === MangaReadingMode.PAGED || readingMode === MangaReadingMode.LONG_STRIP) {
        for (let i = 0; i < pageCount; i++) {
            map[i] = [i]
        }
        return map
    }

    let fullSpreadThreshold = 2000
    const recWidth = getRecurringNumber(Object.values(pageDimensions ?? {}).map(n => n.width))
    if (!!recWidth && recWidth > 0) {
        fullSpreadThreshold = recWidth + 50
    }

    let i = 0
    let mapI = 0
    while (i < pageCount) {
        if (doublePageOffset > 0 && i + 1 <= doublePageOffset) {
            map[mapI] = [i]
            i++
            mapI++
            continue
        }

        const width = pageDimensions?.[i]?.width || 0
        if (width > fullSpreadThreshold) {
            map[mapI] = [i]
            i++
        } else if (
            i + 1 < pageCount
            && !(!!pageDimensions?.[i + 1]?.width && pageDimensions[i + 1].width > fullSpreadThreshold)
        ) {
            map[mapI] = [i, i + 1]
            i += 2
        } else {
            map[mapI] = [i]
            i++
        }
        mapI++
    }

    return map
}

function getRecurringNumber(arr: number[]): number | undefined {
    const counts = new Map<number, number>()

    arr.forEach(num => {
        counts.set(num, (counts.get(num) || 0) + 1)
    })

    let highestCount = 0
    let highestNumber: number | undefined

    counts.forEach((count, num) => {
        if (count > highestCount) {
            highestCount = count
            highestNumber = num
        }
    })

    return highestNumber
}

/*
 * Unused for now: the chapter list no longer auto-jumps to the current chapter.
 * Kept for a possible future "resume at current chapter" feature.
 */
/*
export function getTargetChapterNumber(params: {
    progress: number | undefined
    selectedChapterNumber: number | undefined
    firstUnreadChapterNumber: number | undefined
}): number | undefined {
    const progress = params.progress ?? 0

    if (params.selectedChapterNumber !== undefined && params.selectedChapterNumber > progress) {
        return params.selectedChapterNumber
    }
    if (params.firstUnreadChapterNumber !== undefined) {
        return params.firstUnreadChapterNumber
    }
    if (params.selectedChapterNumber !== undefined) {
        return params.selectedChapterNumber
    }
    return progress > 0 ? progress : undefined
}

export function getChapterListPageIndex(params: {
    chapterNumbers: number[]
    targetChapterNumber: number | undefined
    pageSize: number
}): number {
    if (params.targetChapterNumber === undefined) return 0

    const targetIndex = params.chapterNumbers.findIndex(number => number === params.targetChapterNumber)
    return Math.floor((targetIndex >= 0 ? targetIndex : 0) / params.pageSize)
}
*/
