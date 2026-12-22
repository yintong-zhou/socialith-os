import type { IpcMain } from 'electron'
import { z } from 'zod'
import type { LogInput } from '../shared/logs'
import { errorDetails, logEvent } from './services/app-log'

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

/** What the log records about a generic error or failed result. It never leaves main. */
const failures = new WeakMap<object, LogInput>()

function withFailure<T extends object>(outcome: T, input: Omit<LogInput, 'source'>, source: LogInput['source'] = 'ipc'): T {
  failures.set(outcome, { source, ...input })
  return outcome
}

const failureOf = (outcome: unknown): LogInput | undefined =>
  typeof outcome === 'object' && outcome !== null ? failures.get(outcome) : undefined

/** For a handler that knows better than "an operation failed": throw the result, and the one entry has this source and event. */
export const failedAs = (source: LogInput['source'], event: LogInput['event'], error: unknown): Error =>
  withFailure(new Error('Request failed'), { level: 'error', event, ...errorDetails(error) }, source)

/** Marks what a handler throws or returns after an unexpected error, so `logIpcFailures` can record it with its channel. */
export function unexpectedFailure<T extends object>(outcome: T, error: unknown): T {
  const { source, ...input } = failureOf(error) ?? { source: 'ipc', level: 'error', event: 'ipc_failed', ...errorDetails(error) }
  return withFailure(outcome, input, source)
}

/** The part of `ipcMain` the register functions use. */
export type IpcHandlers = Pick<IpcMain, 'handle'>

/** Records failed calls with their channel, which `createHandler` does not know. The renderer receives the same outcome. */
export function logIpcFailures(ipc: IpcHandlers): IpcHandlers {
  function record(channel: string, outcome: unknown): void {
    const failure = failureOf(outcome)
    // The log drops a channel that is not in the allowlist.
    if (failure) logEvent({ ...failure, channel: channel as LogInput['channel'] })
  }
  return {
    handle: (channel, listener) => ipc.handle(channel, async (event, ...input) => {
      try {
        const result: unknown = await listener(event, ...input)
        record(channel, result)
        return result
      } catch (error) {
        record(channel, error)
        throw error
      }
    })
  }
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
      throw withFailure(new Error('Request refused'), { level: 'warning', event: 'ipc_refused' })
    }
    if (!whileLocked && isLocked()) throw new Error('App locked')
    const parsed = args.safeParse(input)
    if (!parsed.success) throw withFailure(new Error('Invalid request'), { level: 'warning', event: 'ipc_invalid_request' })
    try {
      return await run(...parsed.data)
    } catch (error) {
      // Electron logs handler errors in main, so keep request data and internal details out of the error.
      throw unexpectedFailure(new Error('Request failed'), error)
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
