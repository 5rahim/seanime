export const CAROUSEL_WINDOW_BUFFER = 8
export const CAROUSEL_MIN_SLIDE_WIDTH = 200

/**
 * How many slides to render (as real cards) on first paint: enough to fill the viewport plus a buffer.
 */
export function getInitialCarouselRenderCount(viewportWidth: number, total: number, buffer = CAROUSEL_WINDOW_BUFFER): number {
    if (total <= 0) return 0
    const width = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1920
    return Math.min(total, Math.ceil(width / CAROUSEL_MIN_SLIDE_WIDTH) + buffer)
}

/**
 * Next render count given the slides currently in view. Monotonic: it only ever grows, so cards that were
 * already rendered never turn back into placeholders (no flicker when scrolling back).
 */
export function nextCarouselRenderCount(current: number, slidesInView: readonly number[], total: number, buffer = CAROUSEL_WINDOW_BUFFER): number {
    if (total <= 0) return 0
    if (!slidesInView.length) return Math.min(current, total)
    const wanted = Math.min(total, Math.max(...slidesInView) + 1 + buffer)
    return wanted > current ? wanted : Math.min(current, total)
}
