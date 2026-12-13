import type { Player_PlaybackInfo } from "@/api/generated/types"
import type { MpvPrismPlayer, MpvPrismTrack } from "@mpv-prism/core"
import React from "react"
import { mc_resolveSource } from "./mpv-core"
import type { MpvCoreSoraLyricsSettings } from "./mpv-core.atoms"

export const SORALYRICS_TRACK_PREFIX = "Lyric-MPVmerger "

export const SORALYRICS_DISPLAY_ORDER: MpvCoreSoraLyricsDisplayMode[] = ["both", "japanese", "english", "none"]

export const SORALYRICS_DISPLAY_LABELS: Record<MpvCoreSoraLyricsDisplayMode, string> = {
    both: "JP + EN",
    japanese: "Japanese only",
    english: "English only",
    none: "Off",
}

export function isSoraLyricsTrack(track: MpvPrismTrack): boolean {
    return typeof track.title === "string" && (
        track.title.startsWith(SORALYRICS_TRACK_PREFIX) ||
        track.title.startsWith("SoraLyrics ")
    )
}

type AttachedSoraLyricsTrack = {
    id: number
    path: string
    slot: string
    title: string
    start: number
    finish: number
}

type UseMpvCoreSoraLyricsOptions = {
    player: MpvPrismPlayer | null
    active: boolean
    playbackInfo: Player_PlaybackInfo | null
    fileLoadedTick: number
    currentTime: number
    settings: MpvCoreSoraLyricsSettings
    setSettings: (
        update: MpvCoreSoraLyricsSettings | ((current: MpvCoreSoraLyricsSettings) => MpvCoreSoraLyricsSettings)
    ) => void
    showMessage: (message: string, type?: "message" | "time" | "icon", durationMs?: number) => void
}

export interface MpvCoreSoraLyricsController {
    available: boolean
    detectedPath: string | null
    isResolving: boolean
    statusText: string
    opStatus: string
    edStatus: string
    hasReport: boolean
    cycleDisplayMode: () => void
    retry: () => void
    openReport: () => Promise<void>
    showStatusMessage: () => void
}

function canonicalPath(value: string): string {
    return value.replace(/\\/g, "/").toLowerCase()
}

export function useMpvCoreSoraLyrics(options: UseMpvCoreSoraLyricsOptions): MpvCoreSoraLyricsController {
    const {
        player,
        active,
        playbackInfo,
        fileLoadedTick,
        currentTime,
        settings,
        setSettings,
        showMessage,
    } = options

    const [detectState, setDetectState] = React.useState<{ available: boolean; detectedPath: string | null }>({
        available: false,
        detectedPath: null,
    })
    const [isResolving, setIsResolving] = React.useState(false)
    const [statusText, setStatusText] = React.useState("Waiting for episode")
    const [opStatus, setOpStatus] = React.useState("pending")
    const [edStatus, setEdStatus] = React.useState("pending")
    const [hasReport, setHasReport] = React.useState(false)

    const generationRef = React.useRef(0)
    const activeJobIdRef = React.useRef<string | null>(null)
    const retryTimerRef = React.useRef<number | null>(null)
    const attachedTracksRef = React.useRef<AttachedSoraLyricsTrack[]>([])
    const ownedSidRef = React.useRef<number | null>(null)
    const reportsRef = React.useRef<{ OP?: string; ED?: string }>({})
    const startsRef = React.useRef<{ OP?: number; ED?: number }>({})
    const currentTimeRef = React.useRef(currentTime)
    const settingsRef = React.useRef(settings)
    const playerRef = React.useRef(player)
    const playbackInfoRef = React.useRef(playbackInfo)
    const showMessageRef = React.useRef(showMessage)
    const statusTextRef = React.useRef(statusText)

    React.useEffect(() => {
        currentTimeRef.current = currentTime
    }, [currentTime])
    React.useEffect(() => {
        settingsRef.current = settings
    }, [settings])
    React.useEffect(() => {
        playerRef.current = player
    }, [player])
    React.useEffect(() => {
        playbackInfoRef.current = playbackInfo
    }, [playbackInfo])
    React.useEffect(() => {
        showMessageRef.current = showMessage
    }, [showMessage])
    React.useEffect(() => {
        statusTextRef.current = statusText
    }, [statusText])

    // Detect installed SoraLyrics executable
    React.useEffect(() => {
        let cancelled = false
        const detect = window.electron?.mpvCore?.soraLyricsDetect
        if (!detect) {
            setDetectState({ available: false, detectedPath: null })
            return
        }
        detect(settings.executablePath || undefined)
            .then(result => {
                if (!cancelled) {
                    setDetectState({
                        available: Boolean(result?.available),
                        detectedPath: result?.executablePath ?? null,
                    })
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setDetectState({ available: false, detectedPath: null })
                }
            })
        return () => {
            cancelled = true
        }
    }, [settings.executablePath])

    const clearRetryTimer = React.useCallback(() => {
        if (retryTimerRef.current !== null) {
            window.clearTimeout(retryTimerRef.current)
            retryTimerRef.current = null
        }
    }, [])

    const cancelActiveJob = React.useCallback(() => {
        clearRetryTimer()
        if (activeJobIdRef.current) {
            const jobId = activeJobIdRef.current
            activeJobIdRef.current = null
            window.electron?.mpvCore?.soraLyricsCancel?.(jobId).catch(() => undefined)
        }
    }, [clearRetryTimer])

    const syncSecondaryTrack = React.useCallback(async (targetPlayer: MpvPrismPlayer | null, timePos: number) => {
        const list = attachedTracksRef.current
        if (!targetPlayer || list.length === 0) return

        let nextTrack = list[list.length - 1]
        for (const track of list) {
            if (timePos < track.finish) {
                nextTrack = track
                break
            }
        }
        if (!nextTrack || ownedSidRef.current === nextTrack.id) return

        ownedSidRef.current = nextTrack.id
        try {
            await targetPlayer.setProperty("sub-visibility", "yes").catch(() => undefined)
            await targetPlayer.setProperty("secondary-sub-visibility", "yes").catch(() => undefined)
            await targetPlayer.setProperty("secondary-sub-ass-override", "no").catch(() => undefined)
            try {
                // Pass as string so libmpv receives MPV_FORMAT_STRING (JS numbers map to MPV_FORMAT_DOUBLE, which secondary-sid rejects with rc=-11).
                await targetPlayer.setProperty("secondary-sid", String(nextTrack.id))
            }
            catch {
                await targetPlayer.runCommand("set", "secondary-sid", String(nextTrack.id))
            }
        }
        catch {
            ownedSidRef.current = null
        }
    }, [])

    const removeAttachedTracks = React.useCallback(async (targetPlayer: MpvPrismPlayer | null) => {
        const existing = attachedTracksRef.current
        attachedTracksRef.current = []
        const prevOwned = ownedSidRef.current
        ownedSidRef.current = null

        if (!targetPlayer) return
        if (prevOwned !== null) {
            await targetPlayer.setProperty("secondary-sid", "no").catch(() => undefined)
        }
        for (const track of existing) {
            await targetPlayer.runCommand("sub-remove", track.id).catch(() => undefined)
        }
    }, [])

    const attachTrack = React.useCallback(async (
        targetPlayer: MpvPrismPlayer,
        track: MpvCoreSoraLyricsTrack,
        allowNotify: boolean,
    ) => {
        if (attachedTracksRef.current.some(existing => canonicalPath(existing.path) === canonicalPath(track.path))) {
            return
        }

        const title = `${SORALYRICS_TRACK_PREFIX}${track.slot} · ${track.title}`
        const previousSid = await targetPlayer.getProperty<number | string | boolean>("sid").catch(() => undefined)

        let added = false
        try {
            await targetPlayer.runCommand("sub-add", track.path, "cached", title, "jpn")
            added = true
        }
        catch {
            try {
                await targetPlayer.runCommand("sub-add", track.path, "auto", title, "jpn")
                added = true
            }
            catch {
                added = false
            }
        }
        if (!added) return

        const allTracks = await targetPlayer.getTracks().catch(() => [])
        const matched = allTracks.find(item => (
            (item.type === "sub" || item.type === "subtitle") &&
            item.title === title &&
            (
                !item["external-filename"] ||
                canonicalPath(String(item["external-filename"])) === canonicalPath(track.path)
            )
        )) ?? allTracks.find(item => (
            (item.type === "sub" || item.type === "subtitle") &&
            item.title === title
        ))

        if (!matched || matched.id == null) return
        const trackId = Number(matched.id)
        if (!Number.isFinite(trackId)) return

        // Never hijack primary dialogue subtitle selection
        const currentSid = await targetPlayer.getProperty<number | string | boolean>("sid").catch(() => undefined)
        if (Number(currentSid) === trackId) {
            const restore = previousSid === undefined || previousSid === null || previousSid === false ? "no" : String(previousSid)
            await targetPlayer.setProperty("sid", restore).catch(() => undefined)
        }

        attachedTracksRef.current = [
            ...attachedTracksRef.current,
            {
                id: trackId,
                path: track.path,
                slot: track.slot,
                title: track.title,
                start: Number(track.start) || 0,
                finish: Number(track.end) || 0,
            },
        ].sort((a, b) => a.start - b.start)

        await syncSecondaryTrack(targetPlayer, currentTimeRef.current)

        if (allowNotify) {
            showMessageRef.current(`Lyric-MPVmerger: ${track.slot} ready · ${track.title}`, "message", 3500)
        }
    }, [syncSecondaryTrack])

    const runResolution = React.useCallback(async (opts?: { forceClearTracks?: boolean; notifyStart?: boolean }) => {
        const targetPlayer = playerRef.current
        const info = playbackInfoRef.current
        const currentSettings = settingsRef.current
        const resolveApi = window.electron?.mpvCore?.soraLyricsResolve

        cancelActiveJob()
        const ticket = ++generationRef.current

        if (opts?.forceClearTracks) {
            await removeAttachedTracks(targetPlayer)
        }

        if (!resolveApi || !targetPlayer || !info || !active) {
            setIsResolving(false)
            return
        }

        if (!currentSettings.enabled || currentSettings.displayMode === "none") {
            setIsResolving(false)
            setOpStatus("off")
            setEdStatus("off")
            setStatusText("Lyric-MPVmerger · Off")
            return
        }

        const detectApi = window.electron?.mpvCore?.soraLyricsDetect
        if (detectApi) {
            const detected = await detectApi(currentSettings.executablePath || undefined).catch(() => null)
            if (ticket !== generationRef.current) return
            setDetectState({
                available: Boolean(detected?.available),
                detectedPath: detected?.executablePath ?? null,
            })
            if (!detected?.available) {
                setIsResolving(false)
                setStatusText("Lyric-MPVmerger executable not found")
                return
            }
        }

        const sourcePath = (
            info.playbackType === "localfile" && info.localFile?.path
                ? info.localFile.path
                : mc_resolveSource(info.playbackUri || info.streamUrl)
        )
        if (!sourcePath) return

        const seriesTitle = (
            info.media?.title?.romaji ||
            info.media?.title?.english ||
            info.media?.title?.userPreferred ||
            ""
        )
        const episodeNumber = Number(info.episode?.episodeNumber) || 0
        const malId = Number(info.media?.idMal) || undefined
        const mediaTitle = info.localFile?.name || info.episode?.displayTitle || seriesTitle

        const [durationProp, chaptersProp, allTracks] = await Promise.all([
            targetPlayer.getProperty<number>("duration").catch(() => 0),
            targetPlayer.getProperty<unknown>("chapter-list").catch(() => []),
            targetPlayer.getTracks().catch(() => []),
        ])
        if (ticket !== generationRef.current) return

        const embeddedTracks = allTracks
            .filter(t => !t.external && (t.type === "audio" || t.type === "sub" || t.type === "subtitle"))
            .map(t => ({
                type: t.type === "subtitle" ? "sub" : t.type,
                index: t["ff-index"],
                lang: t.lang,
                title: t.title,
                codec: t.codec,
                selected: Boolean(t.selected),
            }))

        const outcomes: { OP: string; ED: string } = { OP: "pending", ED: "pending" }
        const pendingRetry: { OP?: boolean; ED?: boolean } = {}
        const attempts: { OP: number; ED: number } = { OP: 0, ED: 0 }

        setIsResolving(true)
        setOpStatus("searching")
        setEdStatus("pending")
        setStatusText("Lyric-MPVmerger · Finding OP lyrics...")
        if (opts?.notifyStart && currentSettings.notifications) {
            showMessageRef.current("Lyric-MPVmerger: Updating lyrics...", "message", 2000)
        }

        const runSlot = async (slot: "OP" | "ED", retryOnly = false): Promise<void> => {
            if (ticket !== generationRef.current) return
            const jobId = `lyric-mpvmerger-${ticket}-${slot}-${Date.now()}`
            activeJobIdRef.current = jobId

            if (slot === "OP") setOpStatus("searching")
            else setEdStatus("searching")
            setStatusText(`Lyric-MPVmerger · Finding ${slot} lyrics...`)

            const payload: Record<string, unknown> = {
                path: sourcePath,
                title: mediaTitle,
                duration: Number(durationProp) || 0,
                seekable: true,
                chapters: Array.isArray(chaptersProp) ? chaptersProp : [],
                tracks: embeddedTracks,
                slot,
                session: info.id,
                display: settingsRef.current.displayMode,
                series: seriesTitle || undefined,
                episode: episodeNumber || undefined,
                mal_id: malId,
            }

            const response: MpvCoreSoraLyricsResolveResponse = await resolveApi({
                jobId,
                executablePath: settingsRef.current.executablePath || undefined,
                payload,
            }).catch((err): MpvCoreSoraLyricsResolveResponse => ({
                ok: false,
                error: err instanceof Error ? err.message : String(err),
            }))

            if (activeJobIdRef.current === jobId) {
                activeJobIdRef.current = null
            }
            if (ticket !== generationRef.current || response.cancelled) return

            let completeBoth = false
            let slotOutcome = "needs review"
            const allowNotify = settingsRef.current.notifications && response.result?.osd_notifications !== false

            if (response.ok && response.result && Array.isArray(response.result.tracks)) {
                const answer = response.result
                const answerTracks = answer.tracks ?? []
                if (answer.report) {
                    reportsRef.current[slot] = answer.report
                    setHasReport(true)
                }
                if (answer.placements?.[slot]?.start != null) {
                    startsRef.current[slot] = Number(answer.placements[slot].start)
                }
                if (answer.retry_when_buffered && attempts[slot] < 2) {
                    pendingRetry[slot] = true
                } else {
                    delete pendingRetry[slot]
                }

                slotOutcome = answerTracks.length > 0
                    ? "ready"
                    : (pendingRetry[slot] ? "waiting for stream" : "needs review")

                for (const track of answerTracks) {
                    await attachTrack(targetPlayer, track, allowNotify)
                    if (ticket !== generationRef.current) return
                    if (track.slot === "OP/ED") {
                        completeBoth = true
                        outcomes.ED = "ready"
                        setEdStatus("ready")
                        if (answer.report) reportsRef.current.ED = answer.report
                    }
                }
            } else {
                slotOutcome = "unavailable"
            }

            outcomes[slot] = slotOutcome
            if (slot === "OP") setOpStatus(slotOutcome)
            else setEdStatus(slotOutcome)

            if (slot === "OP" && !completeBoth && !retryOnly) {
                await runSlot("ED", false)
                return
            }

            const summary = `Lyric-MPVmerger · OP ${outcomes.OP} · ED ${outcomes.ED}`
            setStatusText(summary)
            setIsResolving(false)

            if (slotOutcome !== "ready" && allowNotify) {
                showMessageRef.current(summary, "message", 4000)
            }

            if ((pendingRetry.OP || pendingRetry.ED) && ticket === generationRef.current) {
                clearRetryTimer()
                retryTimerRef.current = window.setTimeout(() => {
                    retryTimerRef.current = null
                    if (ticket !== generationRef.current) return
                    const retrySlot: "OP" | "ED" = pendingRetry.OP ? "OP" : "ED"
                    delete pendingRetry[retrySlot]
                    attempts[retrySlot] += 1
                    setIsResolving(true)
                    void runSlot(retrySlot, true)
                }, 25000)
            }
        }

        await runSlot("OP", false)
    }, [active, attachTrack, cancelActiveJob, clearRetryTimer, removeAttachedTracks])

    // Auto-run when a new file finishes loading in MpvCore
    const lastLoadedKeyRef = React.useRef<string>("")
    React.useEffect(() => {
        if (!active || !player || !playbackInfo || fileLoadedTick <= 0) return
        const loadKey = `${playbackInfo.id}:${fileLoadedTick}`
        if (lastLoadedKeyRef.current === loadKey) return
        lastLoadedKeyRef.current = loadKey
        attachedTracksRef.current = []
        ownedSidRef.current = null
        reportsRef.current = {}
        startsRef.current = {}
        setHasReport(false)
        void runResolution({ forceClearTracks: false, notifyStart: false })
    }, [active, player, playbackInfo?.id, fileLoadedTick, runResolution])

    // Re-resolve quickly from cache when displayMode or enabled changes during playback
    const prevModeKeyRef = React.useRef(`${settings.enabled}:${settings.displayMode}:${settings.executablePath}`)
    React.useEffect(() => {
        const nextKey = `${settings.enabled}:${settings.displayMode}:${settings.executablePath}`
        if (prevModeKeyRef.current === nextKey) return
        prevModeKeyRef.current = nextKey
        if (!active || !player || !playbackInfo || fileLoadedTick <= 0) return
        void runResolution({ forceClearTracks: true, notifyStart: false })
    }, [settings.enabled, settings.displayMode, settings.executablePath, active, player, playbackInfo?.id, fileLoadedTick, runResolution])

    // Automatically switch secondary-sid between OP and ED tracks as playback progresses
    React.useEffect(() => {
        if (!active || !player || attachedTracksRef.current.length === 0) return
        void syncSecondaryTrack(player, currentTime)
    }, [active, player, currentTime, syncSecondaryTrack])

    // Cleanup on deactivate / unmount
    React.useEffect(() => {
        if (!active) {
            generationRef.current += 1
            cancelActiveJob()
            attachedTracksRef.current = []
            ownedSidRef.current = null
            reportsRef.current = {}
            startsRef.current = {}
            lastLoadedKeyRef.current = ""
            setHasReport(false)
            setIsResolving(false)
        }
    }, [active, cancelActiveJob])

    React.useEffect(() => {
        return () => {
            generationRef.current += 1
            cancelActiveJob()
        }
    }, [cancelActiveJob])

    const cycleDisplayMode = React.useCallback(() => {
        const current = settingsRef.current
        const currentIdx = SORALYRICS_DISPLAY_ORDER.indexOf(current.enabled ? current.displayMode : "none")
        const nextMode = SORALYRICS_DISPLAY_ORDER[(currentIdx + 1) % SORALYRICS_DISPLAY_ORDER.length]
        setSettings(prev => ({
            ...prev,
            enabled: nextMode !== "none",
            displayMode: nextMode,
        }))
        showMessageRef.current(`Lyric-MPVmerger: ${SORALYRICS_DISPLAY_LABELS[nextMode]}`, "message", 2500)
    }, [setSettings])

    const retry = React.useCallback(() => {
        void runResolution({ forceClearTracks: true, notifyStart: true })
    }, [runResolution])

    const openReport = React.useCallback(async () => {
        const openApi = window.electron?.mpvCore?.soraLyricsOpenReport
        if (!openApi) return
        const edStart = startsRef.current.ED
        const preferredSlot: "OP" | "ED" = edStart != null && currentTimeRef.current >= edStart ? "ED" : "OP"
        const reportPath = reportsRef.current[preferredSlot] || reportsRef.current.OP || reportsRef.current.ED
        if (!reportPath) {
            showMessageRef.current(statusTextRef.current, "message", 3000)
            return
        }
        await openApi(reportPath, settingsRef.current.executablePath || undefined).catch(() => undefined)
    }, [])

    const showStatusMessage = React.useCallback(() => {
        showMessageRef.current(statusTextRef.current, "message", 3500)
    }, [])

    return {
        available: detectState.available,
        detectedPath: detectState.detectedPath,
        isResolving,
        statusText,
        opStatus,
        edStatus,
        hasReport,
        cycleDisplayMode,
        retry,
        openReport,
        showStatusMessage,
    }
}
