import { SERVER_AUTH_TOKEN_STORAGE_KEY } from "@/app/(main)/_atoms/server-status.atoms"
import { getServerBaseUrl } from "@/api/client/server-url"
import { createServerPasswordHMACAuth } from "@/lib/server/hmac-auth"

const IMAGE_PROXY_ENDPOINT = "/api/v1/image-proxy"

let imageProxyToken: { password: string; token: string; expiresAt: number } | null = null

function getImageProxyToken(password: string): string {
    const now = Math.floor(Date.now() / 1000)
    if (imageProxyToken && imageProxyToken.password === password && imageProxyToken.expiresAt > now + 60) {
        return imageProxyToken.token
    }
    const token = createServerPasswordHMACAuth(password).generateTokenSync(IMAGE_PROXY_ENDPOINT)
    imageProxyToken = { password, token, expiresAt: now + 60 * 60 }
    return token
}

function withResizeParams(url: string, opts?: { width?: number; height?: number }) {
    if (!opts?.width && !opts?.height) {
        return url
    }
    const parsed = new URL(url, "http://localhost")
    if (opts.width) {
        parsed.searchParams.set("w", String(opts.width))
    }
    if (opts.height) {
        parsed.searchParams.set("h", String(opts.height))
    }
    const result = parsed.toString()
    return url.startsWith("/") ? result.replace("http://localhost", "") : result
}

function proxyImageUrl(url: string, opts?: { width?: number; height?: number }): string {
    const base = getServerBaseUrl()
    const proxyUrlPrefix = `${base}${IMAGE_PROXY_ENDPOINT}`
    if (url.startsWith(proxyUrlPrefix) || url.startsWith(IMAGE_PROXY_ENDPOINT)) {
        return withResizeParams(url, opts)
    }
    if (base && url.startsWith(base)) {
        return url
    }

    const params = new URLSearchParams({ url })
    if (opts?.width) {
        params.set("w", String(opts.width))
    }
    if (opts?.height) {
        params.set("h", String(opts.height))
    }
    if (typeof window !== "undefined") {
        const password = window.localStorage.getItem(SERVER_AUTH_TOKEN_STORAGE_KEY)
        if (password) {
            const token = getImageProxyToken(password)
            if (token) {
                params.set("token", token)
            }
        }
    }

    return `${base}${IMAGE_PROXY_ENDPOINT}?${params.toString()}`
}

export function getImageUrl(path: string, opts?: { width?: number; height?: number }) {
    if (!path) {
        return path
    }

    if (path.startsWith("{{LOCAL_ASSETS}}")) {
        return `${getServerBaseUrl()}/${path.replace("{{LOCAL_ASSETS}}", "offline-assets")}`
    }

    if (path.startsWith(IMAGE_PROXY_ENDPOINT)) {
        return withResizeParams(path, opts)
    }

    if (/^https?:\/\//i.test(path)) {
        return proxyImageUrl(path, opts)
    }

    return path
}

export function getAssetUrl(path: string) {
    let p = path.replaceAll("\\", "/")

    if (p.startsWith("/")) {
        p = p.substring(1)
    }

    p = encodeURIComponent(p).replace(/\(/g, "%28").replace(/\)/g, "%29")

    if (p.startsWith("{{LOCAL_ASSETS}}")) {
        return `${getServerBaseUrl()}/${p.replace("{{LOCAL_ASSETS}}", "offline-assets")}`
    }

    return `${getServerBaseUrl()}/assets/${p}`
}

export function legacy_getAssetUrl(path: string) {
    let p = path.replaceAll("\\", "/")

    if (p.startsWith("/")) {
        p = p.substring(1)
    }

    p = encodeURIComponent(p).replace(/\(/g, "%28").replace(/\)/g, "%29")

    return `${getServerBaseUrl()}/assets/${p}`
}
