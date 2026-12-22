import type { LogEntry, LogLevel, LogSource } from '../../../../shared/logs'

/** An entry with the text its row shows, in the current language. */
export type LogRow = { entry: LogEntry; time: string; level: string; source: string; event: string; code: string }
/** An empty level or source means all. */
export type LogFilter = { level: LogLevel | ''; source: LogSource | ''; query: string }

/** Every word of the query must appear in the displayed text, in any order. */
export function filterLogs(rows: readonly LogRow[], { level, source, query }: LogFilter): LogRow[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return rows.filter((row) => {
    if ((level && row.entry.level !== level) || (source && row.entry.source !== source)) return false
    const text = [row.time, row.level, row.source, row.event, row.code].join(' ').toLocaleLowerCase()
    return words.every((word) => text.includes(word))
  })
}
