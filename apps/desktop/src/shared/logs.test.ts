import { describe, expect, it } from 'vitest'
import { formatLogEntries, logEntry, MAX_LOG_TEXT_LENGTH, MAX_SELECTED_LOGS, type LogEntry } from './logs'

const id = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
const entry = (index: number, details: Partial<LogEntry> = {}): LogEntry => ({
  id: id(index), time: Date.UTC(2026, 0, 1) + index * 1000, level: 'error', source: 'ipc', event: 'ipc_failed', ...details
})

// Synthetic private values, one per kind the log must never hold.
const SECRETS = ['sk-or-v1-synthetic-0123456789', 'C:\\Users\\someone\\private', 'https://user:pass@example.com/x', 'someone@example.com', 'AcmeWorkspace']

describe('logEntry', () => {
  it('accepts a full entry', () => {
    expect(logEntry.safeParse(entry(1, {
      channel: 'studio:render-media', status: 'timed_out', errorName: 'TypeError', errorCode: 'ENOENT', sqliteCode: 5,
      processType: 'GPU', goneReason: 'crashed', exitCode: 0xC0000005
    })).success).toBe(true)
  })

  it.each(SECRETS)('has no field that accepts %s', (secret) => {
    for (const field of [...Object.keys(logEntry.shape), 'message', 'stack', 'path', 'workspaceId']) {
      expect(logEntry.safeParse({ ...entry(1), [field]: secret }).success, field).toBe(false)
    }
  })

  it.each(['completed', 'ready', 'cancelled', 'declined'])('does not accept %s as a failure', (status) => {
    expect(logEntry.safeParse({ ...entry(1), status }).success).toBe(false)
  })

  it.each([-1, 1.5, 8.64e15 + 1, Number.NaN])('rejects the time %s', (time) => {
    expect(logEntry.safeParse({ ...entry(1), time }).success).toBe(false)
  })
})

describe('formatLogEntries', () => {
  it('writes one line per entry, newest first, whatever the selection order', () => {
    const older = entry(1, { errorName: 'TypeError', channel: 'mcp:inspect', status: undefined })
    const newer = entry(2, { source: 'codex', event: 'provider_run_failed', status: 'timed_out' })
    const text = '2026-01-01T00:00:02.000Z error codex provider_run_failed status=timed_out\n' +
      '2026-01-01T00:00:01.000Z error ipc ipc_failed channel=mcp:inspect errorName=TypeError'
    expect(formatLogEntries([older, newer])).toBe(text)
    expect(formatLogEntries([newer, older])).toBe(text)
    expect(formatLogEntries([])).toBe('')
  })

  it('keeps the newest entries within the count limit and reports the rest', () => {
    const lines = formatLogEntries(Array.from({ length: MAX_SELECTED_LOGS + 5 }, (_, index) => entry(index))).split('\n')
    expect(lines).toHaveLength(MAX_SELECTED_LOGS + 1)
    expect(lines[0]).toContain('00:00:54.000Z')
    expect(lines.at(-1)).toBe('(5 selected entries not included)')
  })

  it('stays within the size limit without cutting a line', () => {
    const long = Array.from({ length: MAX_SELECTED_LOGS }, (_, index) => entry(index, {
      channel: 'agent:save-detected-codex-executable', status: 'authentication_required', errorName: 'BrowserUnavailableError',
      errorCode: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER', sqliteCode: 65_535, processType: 'Pepper Plugin Broker',
      goneReason: 'integrity-failure', exitCode: -(2 ** 31)
    }))
    const text = formatLogEntries(long)
    const lines = text.split('\n')
    expect(text.length).toBeLessThanOrEqual(MAX_LOG_TEXT_LENGTH)
    expect(lines.at(-1)).toBe(`(${MAX_SELECTED_LOGS - lines.length + 1} selected entries not included)`)
    expect(lines.slice(0, -1).every((line) => line.endsWith('exitCode=-2147483648'))).toBe(true)
  })

  it('leaves out entries that carry anything else', () => {
    const poisoned = SECRETS.flatMap((secret) => [
      { ...entry(1), message: secret }, { ...entry(2), errorName: secret }, { ...entry(3), event: secret }
    ]) as unknown as LogEntry[]
    const text = formatLogEntries([...poisoned, entry(4)])
    expect(text).toBe('2026-01-01T00:00:04.000Z error ipc ipc_failed\n(15 selected entries not included)')
  })
})
