import { describe, expect, it } from "vitest"
import { getInitialCarouselRenderCount, nextCarouselRenderCount } from "./carousel-window"

describe("getInitialCarouselRenderCount", () => {
    it("fills the viewport plus a buffer", () => {
        expect(getInitialCarouselRenderCount(1920, 134)).toBe(18)
    })
    it("never exceeds the total", () => {
        expect(getInitialCarouselRenderCount(1920, 5)).toBe(5)
    })
    it("falls back to 1920 for invalid widths", () => {
        expect(getInitialCarouselRenderCount(0, 10)).toBe(10)
        expect(getInitialCarouselRenderCount(NaN, 134)).toBe(18)
    })
    it("returns 0 for empty lists", () => {
        expect(getInitialCarouselRenderCount(1920, 0)).toBe(0)
    })
})

describe("nextCarouselRenderCount", () => {
    it("grows when the user scrolls toward the end of the rendered range", () => {
        expect(nextCarouselRenderCount(18, [15, 16, 17], 134)).toBe(26)
    })
    it("does not shrink when scrolling back", () => {
        expect(nextCarouselRenderCount(18, [3, 4], 134)).toBe(18)
        expect(nextCarouselRenderCount(26, [0, 1], 134)).toBe(26)
    })
    it("caps at the total", () => {
        expect(nextCarouselRenderCount(18, [19], 20)).toBe(20)
    })
    it("keeps the current count when nothing is in view", () => {
        expect(nextCarouselRenderCount(18, [], 134)).toBe(18)
    })
    it("returns 0 for empty lists", () => {
        expect(nextCarouselRenderCount(18, [1], 0)).toBe(0)
    })
})
