import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createScrollActivityTracker } from "./scroll-activity"

describe("createScrollActivityTracker", () => {
    beforeEach(() => {
        vi.useFakeTimers()
    })
    afterEach(() => {
        vi.useRealTimers()
    })

    it("is not scrolling initially", () => {
        const target = new EventTarget()
        const tracker = createScrollActivityTracker(target)
        expect(tracker.isScrolling()).toBe(false)
        tracker.dispose()
    })

    it("is scrolling right after a scroll event", () => {
        const target = new EventTarget()
        const tracker = createScrollActivityTracker(target)
        target.dispatchEvent(new Event("scroll"))
        expect(tracker.isScrolling()).toBe(true)
        tracker.dispose()
    })

    it("stays scrolling until idle time passes since the LAST scroll event", () => {
        const target = new EventTarget()
        const tracker = createScrollActivityTracker(target, 150)
        target.dispatchEvent(new Event("scroll"))
        vi.advanceTimersByTime(100)
        target.dispatchEvent(new Event("scroll"))
        vi.advanceTimersByTime(149)
        expect(tracker.isScrolling()).toBe(true)
        vi.advanceTimersByTime(1)
        expect(tracker.isScrolling()).toBe(false)
        tracker.dispose()
    })

    it("stops tracking after dispose", () => {
        const target = new EventTarget()
        const tracker = createScrollActivityTracker(target)
        tracker.dispose()
        target.dispatchEvent(new Event("scroll"))
        expect(tracker.isScrolling()).toBe(false)
    })
})
