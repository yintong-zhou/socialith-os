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

let isLocked: () => boolean = () => false

/** Main sets this once at startup. While it returns true, only handlers created with `whileLocked` run (SECURITY.md §6). */
export function setLockCheck(check: () => boolean): void {
  isLocked = check
}

/**
 * Wraps one operation for `ipcMain.handle`: checks the sender, refuses it while the app is locked,
 * validates the argument list with a Zod tuple, and never sends internals back to the renderer (SECURITY.md §6, rules 3 and 5).
 */
export function createHandler<S extends z.ZodTuple, R>(
  allowedOrigins: readonly string[],
  args: S,
  run: (...args: z.output<S>) => R | Promise<R>,
  { whileLocked = false } = {}
) {
  return async (event: InvokeEvent, ...input: unknown[]): Promise<Awaited<R>> => {
    if (!isTrustedSender(event, allowedOrigins)) {
      console.warn('IPC call refused')
      throw new Error('Request refused')
    }
    if (!whileLocked && isLocked()) throw new Error('App locked')
    const parsed = args.safeParse(input)
    if (!parsed.success) throw new Error('Invalid request')
    try {
      return await run(...parsed.data)
    } catch {
      // Electron logs handler errors in main, so keep request data and internal details out of the error.
      throw new Error('Request failed')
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
