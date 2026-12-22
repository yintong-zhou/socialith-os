import { expect, it } from 'vitest'
import type { LogEntry } from '../../../../shared/logs'
import { filterLogs, type LogRow } from './log-filter'

const row = (level: LogEntry['level'], source: LogEntry['source'], event: LogEntry['event'], label: string, code: string): LogRow => ({
  entry: { id: crypto.randomUUID(), time: 0, level, source, event }, time: '22/12/2026, 10:00:00', level, source, event: label, code
})
const started = row('info', 'app', 'app_started', 'Avvio dell’app', 'app_started')
const port = row('error', 'mcp', 'mcp_start_failed', 'Il server MCP non si è avviato', 'mcp_start_failed errorCode=EADDRINUSE')
const refused = row('warning', 'ipc', 'ipc_refused', 'Richiesta rifiutata', 'ipc_refused channel=mcp:inspect')
const rows = [started, port, refused]
const all = { level: '', source: '', query: '' } as const

it('filters by severity, source and displayed text, keeping the order', () => {
  expect(filterLogs(rows, all)).toEqual(rows)
  expect(filterLogs(rows, { ...all, level: 'error' })).toEqual([port])
  expect(filterLogs(rows, { ...all, source: 'ipc' })).toEqual([refused])
  expect(filterLogs(rows, { ...all, query: 'eaddrinuse  SERVER' })).toEqual([port])
  expect(filterLogs(rows, { ...all, query: 'MCP' })).toEqual([port, refused])
  expect(filterLogs(rows, { ...all, level: 'info', query: 'mcp' })).toEqual([])
})
