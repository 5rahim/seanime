const RECOVERABLE_MPV_STARTUP_ERRORS = [
    "player is not registered for this renderer",
    "native player must be attached before playback commands",
    "video presenter did not attach before playback commands",
    "mpv-prism player registration",
    "mpv-prism video presenter",
    "mpv-prism load timed out",
    "mpv-prism stop timed out",
]

export function withMpvStartupTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
            reject(new Error(`${label} timed out after ${timeoutMs}ms`))
        }, timeoutMs)
    })
    return Promise.race([promise, timeoutPromise]).finally(() => {
        if (timer !== undefined) {
            clearTimeout(timer)
        }
    })
}

export function isRecoverableMpvStartupError(message: string): boolean {
    const normalized = message.toLowerCase()
    return RECOVERABLE_MPV_STARTUP_ERRORS.some(fragment => normalized.includes(fragment))
}

export async function awaitMpvPlayerRegistration(
    player: { initPromise?: Promise<unknown>; destroyed?: boolean; nativeRegistered?: boolean } | null | undefined,
    timeoutMs = 10_000,
): Promise<boolean> {
    if (!player || player.destroyed) {
        return false
    }
    if (player.initPromise) {
        await withMpvStartupTimeout(Promise.resolve(player.initPromise), timeoutMs, "mpv-prism player registration")
    }
    return !player.destroyed && player.nativeRegistered !== false
}

export const MPV_RESTORE_EOF_GUARD_WINDOW_MS = 3_500
export const MPV_RESTORE_PLAYBACK_ADVANCE_SECONDS = 1.5

export type MpvRestoreEofGuard = {
    token: number
    targetTime: number
    startedAt: number
}

export function createMpvRestoreEofGuard(
    token: number,
    restoreTime: number | null | undefined,
    now = Date.now(),
): MpvRestoreEofGuard | null {
    if (typeof restoreTime !== "number" || !Number.isFinite(restoreTime) || restoreTime <= 0) {
        return null
    }
    return {
        token,
        targetTime: restoreTime,
        startedAt: now,
    }
}

export function shouldClearMpvRestoreEofGuardOnPosition(
    guard: MpvRestoreEofGuard | null,
    token: number,
    position: number,
    paused: boolean,
    now = Date.now(),
): boolean {
    if (!guard || guard.token !== token) {
        return true
    }
    if (now - guard.startedAt > MPV_RESTORE_EOF_GUARD_WINDOW_MS) {
        return true
    }
    return !paused && Number.isFinite(position) && position >= guard.targetTime + MPV_RESTORE_PLAYBACK_ADVANCE_SECONDS
}

export function shouldRecoverFromMpvRestoreEof(
    guard: MpvRestoreEofGuard | null,
    token: number,
    now = Date.now(),
): boolean {
    return Boolean(guard && guard.token === token && now - guard.startedAt <= MPV_RESTORE_EOF_GUARD_WINDOW_MS)
}
