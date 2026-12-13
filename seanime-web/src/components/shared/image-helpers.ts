const imageShimmerEffect = (w: number, h: number) => `
<svg width="${w}" height="${h}" version="1.1" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#2a2a2a" offset="0%" />
      <stop stop-color="#222" offset="50%" />
      <stop stop-color="#2a2a2a" offset="100%" />
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#g)" />
</svg>`

const toBase64 = (str: string) =>
    typeof window === "undefined"
        ? Buffer.from(str).toString("base64")
        : window.btoa(str)

const shimmerCache = new Map<string, `data:image/${string}`>()

export const imageShimmer = (w: number, h: number): `data:image/${string}` => {
    const key = `${w}x${h}`
    const cached = shimmerCache.get(key)
    if (cached) return cached
    const value: `data:image/${string}` = `data:image/svg+xml;base64,${toBase64(imageShimmerEffect(w, h))}`
    shimmerCache.set(key, value)
    return value
}
