import { build } from "esbuild"
import { readFileSync } from "node:fs"

const outfile = "dist/main/preload.cjs"

await build({
    entryPoints: ["src/preload.mjs"],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    outfile,
    external: ["electron"],
    define: { "import.meta.url": '"file:///preload.cjs"' },
    logLevel: "warning",
    plugins: [{
        name: "sandbox-preload",
        setup(b) {
            // Sandboxed preloads expose require("electron") but not node:module.
            b.onResolve({ filter: /^node:module$/ }, () => ({ path: "node:module", namespace: "module-shim" }))
            b.onLoad({ filter: /.*/, namespace: "module-shim" }, () => ({
                contents: "module.exports = { createRequire: () => require }",
                loader: "js",
            }))
            // CPU frame transport needs a native addon, which a sandbox cannot load.
            b.onResolve({ filter: /[\\/]native-loader\.js$/ }, () => ({ path: "native-loader", namespace: "native-shim" }))
            b.onLoad({ filter: /.*/, namespace: "native-shim" }, () => ({
                contents: "export function loadMpvPrismNativeAddon() { throw new Error(\"mpv-prism CPU frame transport is unavailable in a sandboxed preload\") }",
                loader: "js",
            }))
        },
    }],
})

const code = readFileSync(outfile, "utf8")
const required = [...code.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)].map(m => m[1])
const forbidden = [...new Set(required.filter(name => name !== "electron"))]
if (forbidden.length) {
    throw new Error(`sandboxed preload may only require "electron", found: ${forbidden.join(", ")}`)
}
