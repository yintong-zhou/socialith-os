import { z } from 'zod'

/** The part of an IpcMainInvokeEvent read here. Plain objects in tests. */
type InvokeEvent = { senderFrame: { url: string; parent: unknown } | null }

/** `URL.origin` is "null" for custom schemes such as app://, so build it by hand. */
function originOf(url: string): string | null {
  try {
    const parsed = new URL(url)
    return `${parsed.protocol}//${parsed.host}`
  } catch {
    return null
  }
}

/** Only the top frame of the app's own page may call main (SECURITY.md §6, rule 3). */
export function isTrustedSender(event: InvokeEvent, allowedOrigins: readonly string[]): boolean {
  const frame = event.senderFrame
  if (!frame || frame.parent !== null) return false
  const origin = originOf(frame.url)
  return origin !== null && allowedOrigins.includes(origin)
}

/**
 * Wraps one operation for `ipcMain.handle`: checks the sender, validates the argument list with a Zod tuple,
 * and never sends internals back to the renderer (SECURITY.md §6, rules 3 and 5).
 */
export function createHandler<S extends z.ZodTuple, R>(
  allowedOrigins: readonly string[],
  args: S,
  run: (...args: z.output<S>) => R | Promise<R>
) {
  return async (event: InvokeEvent, ...input: unknown[]): Promise<Awaited<R>> => {
    if (!isTrustedSender(event, allowedOrigins)) {
      console.warn('IPC call refused from', event.senderFrame?.url ?? 'a destroyed frame')
      throw new Error('Request refused')
    }
    const parsed = args.safeParse(input)
    if (!parsed.success) throw new Error('Invalid request')
    try {
      return await run(...parsed.data)
    } catch (error) {
      // Electron logs handler errors in main, cause included, and sends only the message to the renderer.
      throw new Error('Request failed', { cause: error })
    }
  }
}

/** An https URL without credentials, normalized, for shell.openExternal (SECURITY.md T2). */
export const externalUrl = z
  .url({ protocol: /^https$/ })
  .max(2048)
  .transform((value, ctx) => {
    const url = new URL(value)
    if (url.username || url.password) {
      ctx.addIssue({ code: 'custom', message: 'URL with credentials' })
      return z.NEVER
    }
    return url.href
  })
