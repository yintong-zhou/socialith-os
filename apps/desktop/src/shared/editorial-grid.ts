import { wallTime, wallTimeFormatter, type EditorialEntry } from './editorial'
import type { PlanSlot } from './plan'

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

/** A post with a planned time, or a slot of the plan that still waits for one. */
export type CalendarItem = { at: number; publishedBefore: EditorialEntry['publishedBefore'] } &
  ({ entry: EditorialEntry; slot?: never } | { slot: PlanSlot; entry?: never })

/** Non-draft entries with a planned time and the given slots, sorted by time. */
export function calendarItems(entries: EditorialEntry[], slots: PlanSlot[]): CalendarItem[] {
  const published = new Map(entries.map(({ draftId, publishedBefore }) => [draftId, publishedBefore]))
  const posts = entries.flatMap((entry): CalendarItem[] =>
    entry.status !== 'draft' && entry.review?.planned ? [{ at: entry.review.planned.at, publishedBefore: entry.publishedBefore, entry }] : [])
  return [...posts, ...slots.map((slot) => ({ at: slot.planned.at, publishedBefore: published.get(slot.draftId ?? '') ?? null, slot }))]
    .sort((a, b) => a.at - b.at)
}

/** The entries `calendarItems` leaves out: drafts outside the given slots, and posts sent to review without a planned time. */
export function unplannedEntries(entries: EditorialEntry[], slots: PlanSlot[]): EditorialEntry[] {
  const inSlot = new Set(slots.map(({ draftId }) => draftId))
  return entries.filter(({ draftId, status, review }) => (status === 'draft' || !review?.planned) && !inSlot.has(draftId))
}

/**
 * The entries without a time that the editorial plan keeps in sight: posts that left their slot for review, and edited posts with
 * an earlier version live. Other loose drafts are only in Publishing. A draft with a slot in any month is on that day instead.
 */
export function unplannedInPlan(entries: EditorialEntry[], slots: PlanSlot[]): EditorialEntry[] {
  return unplannedEntries(entries, slots).filter(({ status, publishedBefore }) => status !== 'draft' || publishedBefore !== null)
}

/** Items keyed by their local date (YYYY-MM-DD) in `timeZone`, in the given order. */
export function itemsByDay(items: CalendarItem[], timeZone: string): Map<string, CalendarItem[]> {
  const formatter = wallTimeFormatter(timeZone)
  const byDay = new Map<string, CalendarItem[]>()
  for (const item of items) {
    const key = wallTime(formatter, item.at).slice(0, 10)
    byDay.set(key, [...(byDay.get(key) ?? []), item])
  }
  return byDay
}
