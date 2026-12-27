import { expect, it } from 'vitest'
import type { EditorialEntry, EditorialStatus } from './editorial'
import { nextActions } from './next-actions'
import type { MetricSnapshot, Publication } from './publications'

const HOUR = 3_600_000
const now = Date.UTC(2027, 0, 20, 12)
const endOfDay = now + 12 * HOUR

const entry = (id: string, status: EditorialStatus, at?: number): EditorialEntry => ({
  draftId: id, versionId: `${id}-version`, revision: 1, caption: id, status, publishedBefore: null,
  review: status === 'draft' ? null : {
    id: `${id}-review`, versionId: `${id}-version`, revision: 1, submittedAt: 0, decision: status === 'inReview' ? null : 'approved',
    decidedAt: null, planned: at === undefined ? null : { at, timeZone: 'UTC' }
  }
})

/** Published `hours` before now. */
const post = (id: string, hours: number, snapshots: Partial<Publication['snapshots']> = {}): Publication => ({
  id, reviewId: `${id}-review`, draftId: id, revision: 1, caption: id, format: null, permalink: 'https://www.instagram.com/p/C0deAb123/',
  publishedAt: now - hours * HOUR, timeZone: 'UTC', boosted: false, accountId: null, snapshots: { h24: [], h72: [], d7: [], ...snapshots }
})
const snapshot = (readAt: number | null): MetricSnapshot => ({ id: 'snapshot', readAt, source: 'synthetic', metrics: {} as MetricSnapshot['metrics'], note: '', savedAt: 0 })

const run = (entries: EditorialEntry[], publications: Publication[] = []) => nextActions(entries, publications, now, endOfDay)

it('has nothing to show when nothing is due', () => {
  expect(run([])).toEqual([])
  expect(run([entry('draft', 'draft'), entry('live', 'published', now)], [post('old', 400)])).toEqual([])
})

it('opens a reading at both ends of its window and not outside', () => {
  const publication = post('p', 0)
  const first = (at: number) => nextActions([], [publication], at, at)[0]
  expect(first(now + 22 * HOUR - 1)).toBeUndefined()
  expect(first(now + 22 * HOUR)).toEqual({ kind: 'metrics', open: true, count: 1, caption: 'p', window: 'h24', at: now + 26 * HOUR })
  expect(first(now + 26 * HOUR)).toMatchObject({ open: true, window: 'h24' })
  expect(first(now + 26 * HOUR + 1)).toBeUndefined()
})

it('does not ask again for a saved or a missed snapshot', () => {
  expect(run([], [post('read', 24, { h24: [snapshot(now)] })])).toEqual([])
  expect(run([], [post('missed', 24, { h24: [snapshot(null)] })])).toEqual([])
})

it('puts the reading that closes first on top and counts the open ones', () => {
  // h72 closes in 6 hours, h24 in 2, d7 in 12. The one that opens later today stays out while others are open.
  expect(run([], [post('h72', 72), post('h24', 24), post('d7', 168), post('later', 20)])).toEqual([
    { kind: 'metrics', open: true, count: 3, caption: 'h24', window: 'h24', at: now + 2 * HOUR }
  ])
})

it('announces the next reading only when it opens before the day ends', () => {
  expect(run([], [post('second', 15), post('first', 20)])).toEqual([
    { kind: 'metrics', open: false, count: 2, caption: 'first', window: 'h24', at: now + 2 * HOUR }
  ])
  expect(run([], [post('midnight', 10)])).toEqual([])
  expect(run([], [post('tomorrow', 5)])).toEqual([])
})

it('lists approved posts that are overdue or planned today', () => {
  const overdue = entry('overdue', 'approved', now - 48 * HOUR)
  const today = entry('today', 'approved', endOfDay - 1)
  expect(run([today, entry('tomorrow', 'approved', endOfDay), overdue, entry('unplanned', 'approved')])).toEqual([
    { kind: 'posts', count: 2, caption: 'overdue', at: now - 48 * HOUR, overdue: true }
  ])
  expect(run([today])).toMatchObject([{ kind: 'posts', count: 1, overdue: false }])
  expect(run([entry('tomorrow', 'approved', endOfDay), entry('unplanned', 'approved')])).toEqual([])
})

it('puts reviews without a planned time last', () => {
  const unplanned = entry('unplanned', 'inReview')
  expect(run([unplanned, entry('late', 'inReview', now + 90 * HOUR), entry('soon', 'inReview', now + 30 * HOUR)])).toEqual([
    { kind: 'reviews', count: 3, caption: 'soon', at: now + 30 * HOUR, draftId: 'soon' }
  ])
  expect(run([unplanned])).toEqual([{ kind: 'reviews', count: 1, caption: 'unplanned', at: null, draftId: 'unplanned' }])
})

it('orders open readings, posts, reviews, then readings that open later', () => {
  const entries = [entry('review', 'inReview'), entry('approved', 'approved', now)]
  const kinds = (publications: Publication[]) => run(entries, publications).map(({ kind }) => kind)
  expect(kinds([post('open', 24)])).toEqual(['metrics', 'posts', 'reviews'])
  expect(kinds([post('later', 20)])).toEqual(['posts', 'reviews', 'metrics'])
})
