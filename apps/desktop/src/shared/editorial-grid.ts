import { wallTime, wallTimeFormatter, type EditorialEntry } from './editorial'

const day = 86_400_000

/** A calendar date as UTC midnight; format it with `timeZone: 'UTC'` to get the right label. */
export type GridDay = { key: string; at: number; inMonth: boolean }

/**
 * Weeks covering a month (`month` is 0-based), including the adjacent-month days that fill the
 * first and last week. Uses as few weeks as needed (4–6). `weekStart` is 0 for Sunday, 1 for Monday.
 */
export function monthGrid(year: number, month: number, weekStart: 0 | 1): GridDay[][] {
  const first = Date.UTC(year, month, 1)
  const lead = (new Date(first).getUTCDay() - weekStart + 7) % 7
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const weeks: GridDay[][] = []
  for (let index = 0; index < Math.ceil((lead + length) / 7) * 7; index++) {
    // UTC has no DST, so whole-day steps stay on midnight.
    const at = first + (index - lead) * day
    if (index % 7 === 0) weeks.push([])
    weeks.at(-1)!.push({ key: new Date(at).toISOString().slice(0, 10), at, inMonth: index >= lead && index < lead + length })
  }
  return weeks
}

/** Non-draft entries with a planned time, keyed by their local date (YYYY-MM-DD) in `timeZone`, sorted by time. */
export function plannedByDay(entries: EditorialEntry[], timeZone: string): Map<string, EditorialEntry[]> {
  const formatter = wallTimeFormatter(timeZone)
  const byDay = new Map<string, EditorialEntry[]>()
  const planned = entries.filter(({ status, review }) => status !== 'draft' && review?.planned)
    .sort((a, b) => a.review!.planned!.at - b.review!.planned!.at)
  for (const entry of planned) {
    const key = wallTime(formatter, entry.review!.planned!.at).slice(0, 10)
    byDay.set(key, [...(byDay.get(key) ?? []), entry])
  }
  return byDay
}
