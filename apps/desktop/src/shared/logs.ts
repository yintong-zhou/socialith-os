import { z } from 'zod'
import type { ClaudeStartStatus } from './agent'
import type { ProviderRunStatus } from './ai-provider'
import { IPC } from './ipc'

// Local application log (YIN-66, SECURITY.md §6 rule 5 and T6). Every field is a closed enum or a bounded number, so a
// message, path, URL, prompt or name has nowhere to go. Do not add a free-text field: add an event code instead.

export const LOG_LEVELS = ['info', 'warning', 'error'] as const
export const LOG_SOURCES = ['app', 'ipc', 'codex', 'openrouter', 'elevenlabs', 'claude', 'mcp', 'rendering', 'renderer'] as const

export const LOG_EVENTS = [
  'app_started',
  'data_open_failed',
  'uncaught_exception',
  'unhandled_rejection',
  'renderer_gone',
  'confirmation_failed',
  'child_process_gone',
  'ipc_refused',
  'ipc_invalid_request',
  'ipc_failed',
  'provider_run_failed',
  'provider_models_failed',
  'claude_session_failed',
  'mcp_start_failed',
  'mcp_listener_failed',
  'mcp_request_failed',
  'mcp_close_failed',
  'mcp_clipboard_clear_failed',
  'render_failed',
  'render_cleanup_failed',
  'run_history_failed'
] as const

/** Statuses worth logging. A finished run, a cancel and a declined confirmation are not problems, so they are not accepted. */
const providerFailure = z.enum([
  'failed', 'timed_out', 'authentication_required', 'configuration_rejected', 'model_unavailable', 'unavailable', 'protocol_error',
  'not_configured', 'busy', 'insufficient_credits', 'rate_limited', 'provider_error', 'invalid_result'
] as const satisfies readonly (Exclude<ProviderRunStatus | ClaudeStartStatus, 'completed' | 'ready' | 'started' | 'cancelled' | 'declined'> | 'invalid_result')[])

/** Known class names only: `error.name` is a writable string. Anything else is recorded as `Other`. */
const errorName = z.enum([
  'Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'AggregateError', 'AbortError', 'TimeoutError',
  'ZodError', 'DrizzleQueryError', 'ServiceError', 'StudioFailure', 'McpStartupError', 'BackgroundImageError',
  'TemplateLayoutError', 'BrowserUnavailableError', 'Other'
])

/** Known system, Node and ServiceError codes only: `error.code` is a writable string too. Others are left out. */
const errorCode = z.enum([
  'EACCES', 'EADDRINUSE', 'EADDRNOTAVAIL', 'EAGAIN', 'EBADF', 'EBUSY', 'ECONNABORTED', 'ECONNREFUSED', 'ECONNRESET',
  'EEXIST', 'EHOSTUNREACH', 'EINVAL', 'EIO', 'EISDIR', 'EMFILE', 'ENETDOWN', 'ENETUNREACH', 'ENFILE', 'ENOENT', 'ENOMEM',
  'ENOSPC', 'ENOTDIR', 'ENOTEMPTY', 'ENOTFOUND', 'EAI_AGAIN', 'EPERM', 'EPIPE', 'EROFS', 'ETIMEDOUT', 'EXDEV', 'UNKNOWN',
  'ABORT_ERR', 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER', 'ERR_DLOPEN_FAILED', 'ERR_INVALID_ARG_TYPE', 'ERR_INVALID_ARG_VALUE',
  'ERR_INVALID_STATE', 'ERR_MODULE_NOT_FOUND', 'ERR_SERVER_NOT_RUNNING', 'ERR_SQLITE_ERROR', 'ERR_STREAM_DESTROYED',
  'ERR_STREAM_PREMATURE_CLOSE', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_SOCKET',
  'NOT_FOUND', 'INVALID_INPUT', 'CONFLICT', 'ARCHIVED'
])

/** Optional details. The process fields use Electron's own values; its free-text `name` and `serviceName` stay out. */
export const logDetails = z.strictObject({
  channel: z.enum(IPC),
  status: providerFailure,
  errorName,
  errorCode,
  /** SQLite result code, for example 5 (busy), 11 (corrupt) or 13 (disk full). */
  sqliteCode: z.int().min(1).max(65_535),
  processType: z.enum(['Utility', 'Zygote', 'Sandbox helper', 'GPU', 'Pepper Plugin', 'Pepper Plugin Broker', 'Unknown']),
  goneReason: z.enum(['clean-exit', 'abnormal-exit', 'killed', 'crashed', 'oom', 'launch-failed', 'integrity-failure', 'memory-eviction']),
  /** Signed or unsigned 32 bits: Windows reports crashes as NTSTATUS values. */
  exitCode: z.int().min(-(2 ** 31)).max(2 ** 32 - 1)
}).partial()

export const logEntry = z.strictObject({
  id: z.uuid(),
  /** UTC milliseconds, within the range Date accepts. */
  time: z.int().min(0).max(8.64e15),
  level: z.enum(LOG_LEVELS),
  source: z.enum(LOG_SOURCES),
  event: z.enum(LOG_EVENTS),
  ...logDetails.shape
})

export type LogEntry = z.infer<typeof logEntry>
export type LogLevel = LogEntry['level']
export type LogSource = LogEntry['source']
export type LogDetails = z.infer<typeof logDetails>
/** What a caller records. The store adds the id and the time. */
export type LogInput = Omit<LogEntry, 'id' | 'time'>

/** Newest first. `unreadable` means a log file exists but could not be read, is far too large or has no valid entry, so an empty list is not an empty log. */
export type LogReadResult = { entries: LogEntry[]; unreadable: boolean }

export const MAX_SELECTED_LOGS = 50
/** Leaves room for instructions within the 16,384 characters of a Codex prompt. */
export const MAX_LOG_TEXT_LENGTH = 8_000
/** Space kept for the line that reports omitted entries. */
const OMITTED_LINE_LENGTH = 60

/** The event code and its details, as the viewer and the AI text show them. */
export function logCode(entry: LogEntry): string {
  return [entry.event, ...logDetails.keyof().options.flatMap((field) => entry[field] === undefined ? [] : [`${field}=${entry[field]}`])].join(' ')
}

/**
 * The exact text shown to the user and sent to an AI provider: use it for both, so they cannot differ.
 * Newest first whatever the selection order. Entries that are invalid or over the limits are counted, never cut mid-line.
 */
export function formatLogEntries(entries: readonly LogEntry[]): string {
  const lines: string[] = []
  let length = 0
  const valid = entries.flatMap((entry) => logEntry.safeParse(entry).data ?? [])
    .sort((a, b) => b.time - a.time || (a.id < b.id ? -1 : 1))
  for (const entry of valid.slice(0, MAX_SELECTED_LOGS)) {
    const line = [new Date(entry.time).toISOString(), entry.level, entry.source, logCode(entry)].join(' ')
    if (length + line.length + 1 > MAX_LOG_TEXT_LENGTH - OMITTED_LINE_LENGTH) break
    lines.push(line)
    length += line.length + 1
  }
  const omitted = entries.length - lines.length
  if (omitted > 0) lines.push(`(${omitted} selected entries not included)`)
  return lines.join('\n')
}
