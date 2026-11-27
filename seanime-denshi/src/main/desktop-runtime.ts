import { net } from "electron"
import http from "node:http"
import { createServer, type AddressInfo } from "node:net"

const LOCAL_EMBED_HOST = "127.0.0.1"
const DESKTOP_SERVER_HOST = "127.0.0.1"
const DESKTOP_SERVER_DEV_PORT = 43000

export const allowedWebviewOrigins = new Set<string>()

let localServerPort: number | undefined
let desktopServerPort = DESKTOP_SERVER_DEV_PORT

export async function configureDesktopServerPort(development: boolean): Promise<void> {
    if (development) return

    desktopServerPort = await new Promise<number>((resolve, reject) => {
        const listener = createServer()
        listener.once("error", reject)
        listener.listen(0, DESKTOP_SERVER_HOST, () => {
            const { port } = listener.address() as AddressInfo
            listener.close(error => error ? reject(error) : resolve(port))
        })
    })
}

export function getLocalServerPort(): number | undefined {
    return localServerPort
}

export function isAllowedLocalEmbedURL(rawURL: string): boolean {
    if (!localServerPort) return false

    try {
        const parsed = new URL(rawURL)
        return parsed.protocol === "http:"
            && parsed.hostname === LOCAL_EMBED_HOST
            && parsed.port === String(localServerPort)
            && parsed.pathname.startsWith("/player/")
    }
    catch {
        return false
    }
}

export function getDesktopServerPort(): number {
    return desktopServerPort
}

export function getDesktopServerBaseUrl(): string {
    return `http://${DESKTOP_SERVER_HOST}:${getDesktopServerPort()}`
}

export async function isDesktopServerReachable(): Promise<boolean> {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 1000)
    try {
        const response = await net.fetch(`${getDesktopServerBaseUrl()}/api/v1/status`, {
            signal: controller.signal,
        })
        if (!response.ok) return false
        const status = await response.json()
        return status.data?.isDesktopSidecar === true && status.data?.serverReady === true
    }
    catch {
        return false
    }
    finally {
        clearTimeout(timeoutId)
    }
}

export function startLocalServer(): number {
    const server = http.createServer((req, res) => {
        const match = req.url?.match(/^\/player\/([\w-]+)/)
        if (!match) {
            res.writeHead(404)
            res.end("Not found")
            return
        }

        const id = match[1]
        let url = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&enablejsapi=1&autoplay=1&playsinline=1&modestbranding=1&rel=0e`
        if (id.startsWith("compact_")) {
            const videoID = id.substring(8)
            url = `https://www.youtube-nocookie.com/embed/${videoID}?autoplay=1&controls=0&mute=1&disablekb=1&loop=1&vq=medium&playlist=${videoID}&cc_lang_pref=ja&enablejsapi=true`
        }
        if (id.startsWith("banner_")) {
            const videoID = id.substring(7)
            url = `https://www.youtube-nocookie.com/embed/${videoID}?autoplay=1&controls=0&mute=1&disablekb=1&loop=1&playlist=${videoID}&cc_lang_pref=ja&enablejsapi=true`
        }

        res.writeHead(200, { "Content-Type": "text/html" })
        res.end(`<!DOCTYPE html>
<html lang="en">
<head><style>html,body{margin:0;height:100%;background:black}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}</style></head>
<body><iframe src="${url}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></body>
</html>`)
    })

    server.listen(0)
    localServerPort = (server.address() as AddressInfo).port
    console.log(`Local server running at http://${LOCAL_EMBED_HOST}:${localServerPort}`)
    return localServerPort
}
