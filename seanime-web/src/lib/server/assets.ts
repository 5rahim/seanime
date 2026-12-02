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

function proxyImageUrl(url: string): string {
    const base = getServerBaseUrl()
    if (base && url.startsWith(base)) {
        return url
    }

    const params = new URLSearchParams({ url })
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

export function getImageUrl(path: string) {
    if (!path) {
        return path
    }

    if (path.startsWith("{{LOCAL_ASSETS}}")) {
        return `${getServerBaseUrl()}/${path.replace("{{LOCAL_ASSETS}}", "offline-assets")}`
    }

    if (/^https?:\/\//i.test(path)) {
        return proxyImageUrl(path)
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
