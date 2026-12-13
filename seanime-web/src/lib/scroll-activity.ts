export type ScrollActivityTracker = {
    isScrolling: () => boolean
    dispose: () => void
}

/**
 * Tracks whether the page (or any scrollable element) has scrolled within the last `idleMs`.
 * Uses a passive capture listener so it never blocks scrolling.
 */
export function createScrollActivityTracker(
    target: Pick<EventTarget, "addEventListener" | "removeEventListener">,
    idleMs = 150,
): ScrollActivityTracker {
    let scrolling = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const onScroll = () => {
        scrolling = true
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => {
            scrolling = false
            timer = null
        }, idleMs)
    }

    target.addEventListener("scroll", onScroll, { capture: true, passive: true })

    return {
        isScrolling: () => scrolling,
        dispose: () => {
            target.removeEventListener("scroll", onScroll, { capture: true } as EventListenerOptions)
            if (timer) clearTimeout(timer)
            timer = null
            scrolling = false
        },
    }
}

let shared: ScrollActivityTracker | null = null

export function isPageScrolling(): boolean {
    if (typeof window === "undefined") return false
    if (!shared) shared = createScrollActivityTracker(window)
    return shared.isScrolling()
}
