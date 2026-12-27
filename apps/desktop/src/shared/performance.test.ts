import { expect, it } from 'vitest'
import { PERFORMANCE_METRICS, performance, type PostGroup } from './performance'
import type { MetricSnapshot, MetricValue, Publication } from './publications'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const now = Date.UTC(2027, 0, 20, 12)

const value = (amount: number | null, quality: 'actual' | 'estimated' = 'actual'): MetricValue =>
  amount === null ? { quality: 'missing', reason: 'notShownYet' } : { quality, value: amount }
/** Engagement equals `likes`: the other parts are zero. */
const reading = (reach: number | null, likes: number | null, extra: Partial<MetricSnapshot> = {}): MetricSnapshot => ({
  id: 'snapshot', readAt: now - DAY, source: 'manual', note: '', savedAt: 0,
  metrics: { reach: value(reach, 'estimated'), likes: value(likes), comments: value(0), saves: value(0), shares: value(0), follows: value(null) }, ...extra
})
const post = (d7: MetricSnapshot[], extra: Partial<Publication> = {}): Publication => ({
  id: 'post', reviewId: 'review', draftId: 'draft', revision: 1, caption: '', format: 'reel', permalink: 'https://www.instagram.com/p/C0deAb123/',
  publishedAt: now - 10 * DAY, timeZone: 'UTC', boosted: false, accountId: 'a', snapshots: { h24: [], h72: [], d7 }, ...extra
})
const complete = { missing: 0, causes: { noSnapshot: 0, noValue: 0, reachZero: 0 } }
const run = (posts: Publication[], selected: string | null = 'a', days = 30, at = now) => performance(posts, ['a', 'b'], selected, days, at)

it('takes the median of the posts, sorted as numbers', () => {
  expect(run([post([reading(100, 10)]), post([reading(100, 9)]), post([reading(100, 100)])]).total.metrics.engagement)
    .toEqual({ series: [{ source: 'manual', median: 10, n: 3, estimated: false, readAt: now - DAY }], ...complete })
  const { metrics } = run([post([reading(100, 10)]), post([reading(300, 15)])]).total
  expect(metrics.engagement?.series[0]?.median).toBe(12.5)
  // The median of 10% and 5%, not 25 / 400.
  expect(metrics.engagementRate?.series).toEqual([{ source: 'manual', median: 7.5, n: 2, estimated: true, readAt: now - DAY }])
})

it('counts the engagement of every post in a workspace without accounts, and combines no reach', () => {
  const { total, unassigned } = performance([post([reading(100, 10)], { accountId: null }), post([reading(100, 30)], { accountId: null })], [], null, 30, now)
  expect(total).toMatchObject({ posts: 2, pending: 0, metrics: { engagement: { series: [{ median: 20, n: 2 }], missing: 0 } } })
  expect(Object.keys(total.metrics)).toEqual(['engagement'])
  expect(unassigned).toBe(2)
})

it('reconciles with the source: values, missing and pending add up to the posts in every group', () => {
  const posts = [
    post([reading(100, 10)]), post([reading(null, 10)]), post([reading(0, 0)], { format: null }), post([]),
    post([reading(null, null, { readAt: null })], { format: 'image' }), post([reading(50, 5, { source: 'api' })]),
    post([], { publishedAt: now - DAY }), post([reading(80, 8)], { accountId: 'b' }), post([reading(70, 7)], { accountId: null }),
    post([reading(900, 90)], { boosted: true }), post([reading(900, 90, { source: 'synthetic' })])
  ]
  for (const selected of [null, 'a', 'b']) {
    const { total, groups, boosted, synthetic } = run(posts, selected)
    for (const group of [total, ...groups] as PostGroup[]) {
      for (const metric of PERFORMANCE_METRICS) {
        const summary = group.metrics[metric]
        if (summary) expect(summary.series.reduce((sum, { n }) => sum + n, 0) + summary.missing + group.pending).toBe(group.posts)
      }
    }
    expect(groups.reduce((sum, group) => sum + group.posts, 0)).toBe(total.posts)
    expect(total.posts + boosted + synthetic).toBe(posts.filter(({ accountId }) => selected === null || accountId === selected).length)
  }
  // Reach 0 is a value, but it gives no rate.
  const { metrics, pending } = run(posts).total
  expect(pending).toBe(1)
  expect(metrics.reach).toMatchObject({ series: [{ n: 2 }, { n: 1 }], missing: 3 })
  expect(metrics.engagementRate).toMatchObject({ series: [{ n: 1 }, { n: 1 }], missing: 4, causes: { noSnapshot: 1, noValue: 2, reachZero: 1 } })
  expect(metrics.reach?.causes).toEqual({ noSnapshot: 1, noValue: 2, reachZero: 0 })
})

it('is pending until the 7-day window closes, then missing', () => {
  const closes = post([]).publishedAt + 180 * HOUR
  expect(run([post([])], 'a', 30, closes).total).toMatchObject({ pending: 1, metrics: { reach: { missing: 0 } } })
  expect(run([post([])], 'a', 30, closes + 1).total).toMatchObject({ pending: 0, metrics: { reach: { missing: 1 } } })
})

it('counts a boosted post with synthetic numbers once', () => {
  expect(run([post([reading(1, 1, { source: 'synthetic' })], { boosted: true })])).toMatchObject({ boosted: 1, synthetic: 0, total: { posts: 0 } })
})

it('uses only the newest revision', () => {
  expect(run([post([reading(100, null), reading(100, 40)])]).total.metrics.engagement).toEqual({ series: [], missing: 1, causes: { noSnapshot: 0, noValue: 1, reachZero: 0 } })
})

it('keeps manual and API readings apart', () => {
  expect(run([post([reading(100, 10)]), post([reading(100, 30, { source: 'api' })])]).total.metrics.engagement?.series).toEqual([
    { source: 'manual', median: 10, n: 1, estimated: false, readAt: now - DAY }, { source: 'api', median: 30, n: 1, estimated: false, readAt: now - DAY }
  ])
})

it('combines only the engagement count across accounts', () => {
  const { total, groups } = run([
    post([reading(100, 10)]), post([reading(100, 20)]), post([reading(900, 60)], { accountId: 'b' }), post([reading(5, 5)], { accountId: 'removed' })
  ], null)
  expect(total.metrics).toEqual({ engagement: { series: [{ source: 'manual', median: 15, n: 4, estimated: false, readAt: now - DAY }], ...complete } })
  expect(groups.map(({ key, posts, metrics }) => [key, posts, metrics.reach?.series[0]?.median])).toEqual([['a', 2, 100], ['b', 1, 900], [null, 1, undefined]])
})

it('compares the formats of one account and tells which posts have no account', () => {
  const { groups, unassigned } = run([
    post([reading(100, 10)]), post([reading(100, 10)], { format: null }), post([reading(100, 10)], { accountId: 'b', format: 'image' }),
    post([], { accountId: null })
  ])
  expect(groups.map(({ key, posts }) => [key, posts])).toEqual([['reel', 1], [null, 1]])
  expect(unassigned).toBe(1)
  // An account without posts stays in the comparison of accounts.
  expect(run([post([])], null).groups.map(({ key, posts }) => [key, posts])).toEqual([['a', 1], ['b', 0]])
})

it('filters by the day a post reached 7 days and keeps the ones that have not yet', () => {
  const published = (days: number) => post([], { publishedAt: now - days * DAY })
  const posts = [published(1), published(14), published(15), published(37), published(38)]
  expect(run(posts, 'a', 7).total.posts).toBe(2)
  expect(run(posts, 'a', 30).total.posts).toBe(4)
})

it('takes freshness from the newest reading, not from a missed one', () => {
  expect(run([post([reading(1, 1)]), post([reading(1, 1, { readAt: now - 2 * DAY })]), post([reading(null, null, { readAt: null })])]).total.readAt).toBe(now - DAY)
  expect(run([post([])]).total.readAt).toBeNull()
  // A median has the time of its own values: the newer reading has no reach.
  const { metrics } = run([post([reading(100, 1, { readAt: now - 5 * DAY })]), post([reading(null, 1)])]).total
  expect([metrics.reach?.series[0]?.readAt, metrics.engagement?.series[0]?.readAt]).toEqual([now - 5 * DAY, now - DAY])
})
