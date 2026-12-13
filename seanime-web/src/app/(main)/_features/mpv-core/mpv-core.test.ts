import { describe, expect, it } from "vitest"
import {
    awaitMpvPlayerRegistration,
    createMpvRestoreEofGuard,
    isRecoverableMpvStartupError,
    MPV_RESTORE_EOF_GUARD_WINDOW_MS,
    MPV_RESTORE_PLAYBACK_ADVANCE_SECONDS,
    shouldClearMpvRestoreEofGuardOnPosition,
    shouldRecoverFromMpvRestoreEof,
    withMpvStartupTimeout,
} from "./mpv-core-startup"

describe("withMpvStartupTimeout", () => {
    it("resolves when the promise finishes before the deadline", async () => {
        await expect(withMpvStartupTimeout(Promise.resolve("ok"), 100, "mpv-prism test")).resolves.toBe("ok")
    })

    it("rejects with a labeled timeout error when the promise hangs", async () => {
        const never = new Promise<void>(() => {})
        await expect(withMpvStartupTimeout(never, 20, "mpv-prism load")).rejects.toThrow(
            "mpv-prism load timed out after 20ms",
        )
    })
})

describe("awaitMpvPlayerRegistration", () => {
    it("waits for initPromise and returns true when nativeRegistered succeeds", async () => {
        const player = {
            destroyed: false,
            nativeRegistered: false,
            initPromise: new Promise<void>(resolve => {
                setTimeout(() => {
                    player.nativeRegistered = true
                    resolve()
                }, 15)
            }),
        }
        await expect(awaitMpvPlayerRegistration(player, 200)).resolves.toBe(true)
    })

    it("returns false when nativeRegistered stays false or player is destroyed", async () => {
        await expect(awaitMpvPlayerRegistration({
            destroyed: false,
            nativeRegistered: false,
            initPromise: Promise.resolve(),
        }, 100)).resolves.toBe(false)

        await expect(awaitMpvPlayerRegistration({
            destroyed: true,
            nativeRegistered: true,
            initPromise: Promise.resolve(),
        }, 100)).resolves.toBe(false)

        await expect(awaitMpvPlayerRegistration(null, 100)).resolves.toBe(false)
    })

    it("rejects when initPromise never settles", async () => {
        await expect(awaitMpvPlayerRegistration({
            destroyed: false,
            nativeRegistered: false,
            initPromise: new Promise<void>(() => {}),
        }, 20)).rejects.toThrow("mpv-prism player registration timed out after 20ms")
    })
})

describe("isRecoverableMpvStartupError", () => {
    it("recognizes registration, presenter, and timeout startup errors", () => {
        expect(isRecoverableMpvStartupError("mpv-prism player is not registered for this renderer")).toBe(true)
        expect(isRecoverableMpvStartupError("native player must be attached before playback commands")).toBe(true)
        expect(isRecoverableMpvStartupError("mpv-prism video presenter did not attach before playback commands")).toBe(true)
        expect(isRecoverableMpvStartupError("mpv-prism player registration timed out after 10000ms")).toBe(true)
        expect(isRecoverableMpvStartupError("mpv-prism video presenter timed out after 15000ms")).toBe(true)
        expect(isRecoverableMpvStartupError("mpv-prism load timed out after 12000ms")).toBe(true)
        expect(isRecoverableMpvStartupError("mpv-prism stop timed out after 5000ms")).toBe(true)
    })

    it("ignores unrelated playback errors", () => {
        expect(isRecoverableMpvStartupError("Failed to open HTTP stream 404")).toBe(false)
    })
})

describe("Resume-EOF guard", () => {
    it("creates a guard only for positive finite restore times", () => {
        expect(createMpvRestoreEofGuard(1, 2122.26, 1000)).toEqual({
            token: 1,
            targetTime: 2122.26,
            startedAt: 1000,
        })
        expect(createMpvRestoreEofGuard(1, 0, 1000)).toBeNull()
        expect(createMpvRestoreEofGuard(1, -5, 1000)).toBeNull()
        expect(createMpvRestoreEofGuard(1, undefined, 1000)).toBeNull()
        expect(createMpvRestoreEofGuard(1, Number.NaN, 1000)).toBeNull()
    })

    it("recovers from EOF only within the guard window for the matching session token", () => {
        const guard = createMpvRestoreEofGuard(3, 1800, 10_000)
        expect(shouldRecoverFromMpvRestoreEof(guard, 3, 10_500)).toBe(true)
        expect(shouldRecoverFromMpvRestoreEof(guard, 3, 10_000 + MPV_RESTORE_EOF_GUARD_WINDOW_MS)).toBe(true)
        expect(shouldRecoverFromMpvRestoreEof(guard, 3, 10_000 + MPV_RESTORE_EOF_GUARD_WINDOW_MS + 1)).toBe(false)
        expect(shouldRecoverFromMpvRestoreEof(guard, 4, 10_500)).toBe(false)
        expect(shouldRecoverFromMpvRestoreEof(null, 3, 10_500)).toBe(false)
    })

    it("clears the guard once unpaused playback advances past the target or the window expires", () => {
        const guard = createMpvRestoreEofGuard(2, 500, 10_000)
        // Still paused or not far enough past target -> keep guard
        expect(shouldClearMpvRestoreEofGuardOnPosition(guard, 2, 505, true, 10_500)).toBe(false)
        expect(shouldClearMpvRestoreEofGuardOnPosition(guard, 2, 500.5, false, 10_500)).toBe(false)
        // Normal playback advanced past target -> clear guard
        expect(shouldClearMpvRestoreEofGuardOnPosition(
            guard,
            2,
            500 + MPV_RESTORE_PLAYBACK_ADVANCE_SECONDS,
            false,
            10_500,
        )).toBe(true)
        // Expired window or token mismatch -> clear guard
        expect(shouldClearMpvRestoreEofGuardOnPosition(guard, 2, 500, false, 10_000 + MPV_RESTORE_EOF_GUARD_WINDOW_MS + 1)).toBe(true)
        expect(shouldClearMpvRestoreEofGuardOnPosition(guard, 99, 500, false, 10_500)).toBe(true)
    })
})
