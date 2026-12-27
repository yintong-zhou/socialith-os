import { randomUUID } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { logDetails, logEntry, type LogDetails, type LogEntry, type LogInput, type LogReadResult } from '../../shared/logs'

/** Per file. With one rotated file the log uses at most twice this. */
const MAX_FILE_BYTES = 512 * 1024
export const MAX_LOG_ENTRIES = 500
/** A flood of failures must not rotate the history away or keep main busy, so entries over this are dropped. */
const MAX_ENTRIES_PER_WINDOW = 60
const WINDOW_MS = 60_000
/**
 * Never dropped: they say why the app or a window stopped, and no IPC or MCP request is known to repeat them. An unhandled rejection is not here:
 * the app goes on after it, and asynchronous work started by an IPC or MCP request could repeat it.
 */
const CRASH_EVENTS: ReadonlySet<string> = new Set<LogInput['event']>(['uncaught_exception', 'renderer_gone', 'child_process_gone'])
/** Enough for a wrapped error, and a bound for circular causes. */
const MAX_CAUSES = 5

function parseLine(line: string): LogEntry | undefined {
  try {
    return logEntry.safeParse(JSON.parse(line)).data
  } catch {
    return undefined
  }
}

/** Keeps the details that pass the schema, so one bad value never loses the event or reaches the file. */
function validDetails(input: LogInput): LogDetails {
  return Object.fromEntries(Object.entries(logDetails.shape).flatMap(([field, schema]) => {
    const value = schema.safeParse(input[field as keyof LogDetails]).data
    return value === undefined ? [] : [[field, value]]
  }))
}

/**
 * Reduces a thrown value to its class, code and SQLite result code. The message, stack and path are never read.
 * Wrapped errors are followed, because the useful code is often on the cause.
 */
export function errorDetails(error: unknown): Pick<LogEntry, 'errorName' | 'errorCode' | 'sqliteCode'> {
  const { errorName, errorCode, sqliteCode } = logDetails.shape
  const details: ReturnType<typeof errorDetails> = {}
  try {
    let current = error
    for (let depth = 0; depth < MAX_CAUSES && typeof current === 'object' && current !== null; depth++) {
      const { name, code, errcode, cause } = current as { name?: unknown; code?: unknown; errcode?: unknown; cause?: unknown }
      // Several app errors never set `name`, so their class name comes first.
      details.errorName ??= errorName.safeParse(current.constructor?.name).data ?? errorName.safeParse(name).data
      details.errorCode ??= errorCode.safeParse(code).data
      details.sqliteCode ??= sqliteCode.safeParse(errcode).data
      current = cause
    }
  } catch {
    // A getter or proxy on the thrown value can throw as well.
  }
  details.errorName ??= 'Other'
  return details
}

/**
 * Local application log (YIN-66): JSON lines in `<dataDir>/logs`, outside the database so it works when that cannot open.
 * Nothing touches the disk until the first entry.
 */
export function createAppLog(dataDir: string, { maxFileBytes = MAX_FILE_BYTES } = {}) {
  const directory = join(dataDir, 'logs')
  const current = join(directory, 'app.jsonl')
  const rotated = join(directory, 'app.1.jsonl')

  let windowStart = -Infinity
  let written = 0

  /** One fixed window. Monotonic time, so a clock change cannot silence the log. */
  function overLimit(event: string): boolean {
    if (CRASH_EVENTS.has(event)) return false
    const now = performance.now()
    if (now - windowStart >= WINDOW_MS) {
      windowStart = now
      written = 0
    }
    return ++written > MAX_ENTRIES_PER_WINDOW
  }

  function scan(limit: number, wanted: (entry: LogEntry) => boolean): LogReadResult {
    const entries: LogEntry[] = []
    let unreadable = false
    for (const file of [current, rotated]) {
      let text: string
      try {
        // The app never writes a file this large, so another program did: loading it could block or exhaust main.
        if (statSync(file).size > 2 * maxFileBytes) {
          unreadable = true
          continue
        }
        text = readFileSync(file, 'utf8')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') unreadable = true
        continue
      }
      let valid = false
      // File order, not time order: the system clock can move backwards.
      for (const line of text.split('\n').reverse()) {
        if (entries.length >= limit) return { entries, unreadable }
        const entry = parseLine(line)
        if (!entry) continue
        valid = true
        if (wanted(entry)) entries.push(entry)
      }
      if (!valid && text.trim()) unreadable = true
    }
    return { entries, unreadable }
  }

  return {
    /** Never throws, so it is safe in a crash handler. An entry that cannot be written is lost. */
    record(input: LogInput): void {
      try {
        const { level, source, event } = input
        if (overLimit(event)) return
        const entry = logEntry.parse({ id: randomUUID(), time: Date.now(), level, source, event, ...validDetails(input) })
        // The newline comes first, so a line cut short by a crash cannot swallow the next entry.
        const line = '\n' + JSON.stringify(entry)
        // ponytail: one synchronous stat and append per entry, and rotation assumes one app instance. Fine for failures and
        // lifecycle events; switch to a buffered async writer if anything logs more than a few entries per second.
        mkdirSync(directory, { recursive: true })
        const size = statSync(current, { throwIfNoEntry: false })?.size ?? 0
        // If the rename fails the entry is dropped: the size cap holds.
        if (size > 0 && size + line.length > maxFileBytes) renameSync(current, rotated)
        appendFileSync(current, line, { mode: 0o600 })
      } catch {
        // Logging must never break the caller.
      }
    },
    read: (limit = MAX_LOG_ENTRIES): LogReadResult => scan(Math.min(limit, MAX_LOG_ENTRIES), () => true),
    /** Entries that were rotated away are missing from the result. */
    find(ids: readonly string[]): LogReadResult {
      const wanted = new Set(ids)
      // `delete` matches each id once: a line copied inside the file must not hide a missing entry.
      return scan(Math.min(wanted.size, MAX_LOG_ENTRIES), ({ id }) => wanted.delete(id))
    }
  }
}

export type AppLog = ReturnType<typeof createAppLog>

let appLog: AppLog | undefined

/** Main sets this once at startup. Before that, and in tests that do not set it, nothing is recorded. */
export function setAppLog(log: AppLog | undefined): void {
  appLog = log
}

export function logEvent(input: LogInput): void {
  appLog?.record(input)
}

/** Records how a provider call ended, only if that is a failure: a finished run, a cancel and a declined confirmation are not. */
export function logProviderOutcome(
  source: 'codex' | 'claude' | 'openrouter' | 'elevenlabs', outcome: string, event: 'provider_run_failed' | 'provider_models_failed' = 'provider_run_failed'
): void {
  const status = logDetails.shape.status.safeParse(outcome).data
  if (status) logEvent({ level: status === 'busy' || status === 'not_configured' ? 'warning' : 'error', source, event, status })
}
