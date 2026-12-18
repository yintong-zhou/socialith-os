import { isAbsolute, relative, resolve } from 'node:path'

export const RENDERER_SCHEME = 'app'
const RENDERER_HOST = 'renderer'
export const RENDERER_ORIGIN = `${RENDERER_SCHEME}://${RENDERER_HOST}`
export const RENDERER_INDEX_URL = `${RENDERER_ORIGIN}/index.html`

/**
 * Maps a request on the renderer protocol to a file inside `root`.
 * Returns null for another host, malformed escapes, or any path that would leave `root`.
 */
export function resolveRendererFile(root: string, requestUrl: string): string | null {
  const url = new URL(requestUrl)
  if (url.protocol !== `${RENDERER_SCHEME}:` || url.host !== RENDERER_HOST) return null

  let file: string
  try {
    // Decode before checking: %2f and %5c only become separators after decoding.
    file = resolve(root, decodeURIComponent(url.pathname).slice(1))
  } catch {
    return null
  }

  const inside = relative(root, file)
  return inside && !inside.startsWith('..') && !isAbsolute(inside) ? file : null
}
