import { expect, it } from 'vitest'
import { deriveMetrics, METRICS, parsePermalink, snapshotInput, snapshotRange, type MetricValues } from './publications'

const values = (numbers: Partial<Record<typeof METRICS[number], number>>): MetricValues => Object.fromEntries(METRICS.map((metric) => {
  const value = numbers[metric]
  return [metric, value === undefined ? { quality: 'missing', reason: 'notShownYet' } : { quality: 'actual', value }]
})) as MetricValues

it('keeps one canonical address for a post, whatever form it was copied in', () => {
  const post = { shortcode: 'C0de_-Ab123', permalink: 'https://www.instagram.com/p/C0de_-Ab123/' }
  expect(parsePermalink('https://www.instagram.com/p/C0de_-Ab123/')).toEqual(post)
  expect(parsePermalink(' https://instagram.com/synthetic.account/p/C0de_-Ab123?igsh=abc#top ')).toEqual(post)
  expect(parsePermalink('https://www.instagram.com/reels/C0de_-Ab123')).toEqual({ ...post, permalink: 'https://www.instagram.com/reel/C0de_-Ab123/' })
})

it.each([
  'C0deAb123', 'http://www.instagram.com/p/C0deAb123/', 'https://instagram.com.example.org/p/C0deAb123/', 'https://example.org/p/C0deAb123/',
  'https://user@www.instagram.com/p/C0deAb123/', 'https://www.instagram.com:8443/p/C0deAb123/', 'https://www.instagram.com/synthetic.account/',
  'https://www.instagram.com/stories/synthetic/123456789/', 'https://www.instagram.com/p/C0deAb123/liked_by/', 'javascript:alert(1)'
])('refuses %s as a post address', (input) => expect(parsePermalink(input)).toBeNull())

it('opens each snapshot in its own window', () => {
  const hour = 3_600_000
  expect(snapshotRange('h24', 0)).toEqual({ from: 22 * hour, to: 26 * hour })
  expect(snapshotRange('h72', 0)).toEqual({ from: 66 * hour, to: 78 * hour })
  expect(snapshotRange('d7', 0)).toEqual({ from: 6.5 * 24 * hour, to: 7.5 * 24 * hour })
})

it('calculates engagement and rates, and never turns a missing part into zero', () => {
  // The synthetic example of EXPERIMENTS.md, section 3.3.
  expect(deriveMetrics(values({ reach: 200, likes: 12, comments: 2, saves: 4, shares: 2 }))).toEqual({
    engagement: { value: 20, quality: 'actual' }, engagementRate: { value: 10, quality: 'actual' }, saveRate: { value: 2, quality: 'actual' },
    shareRate: { value: 1, quality: 'actual' }, followRate: { missing: 'component' }
  })
  const estimatedReach = { ...values({ likes: 12, comments: 2, saves: 4, shares: 2 }), reach: { quality: 'estimated' as const, value: 200 } }
  expect(deriveMetrics(estimatedReach)).toMatchObject({ engagement: { quality: 'actual' }, engagementRate: { value: 10, quality: 'estimated' } })
  expect(deriveMetrics(values({ reach: 200, likes: 12, comments: 2, saves: 4 }))).toMatchObject({
    engagement: { missing: 'component' }, engagementRate: { missing: 'component' }, saveRate: { value: 2 }
  })
  expect(deriveMetrics(values({ reach: 0, likes: 0, comments: 0, saves: 0, shares: 0 }))).toMatchObject({
    engagement: { value: 0 }, engagementRate: { missing: 'reachZero' }
  })
  expect(deriveMetrics(values({ likes: 1, comments: 1, saves: 1, shares: 1 }))).toMatchObject({
    engagement: { value: 4 }, engagementRate: { missing: 'component' }
  })
})

it('accepts a snapshot only when every value or its absence is explained', () => {
  const base = {
    publicationId: '019b0000-0000-7000-8000-000000000001', window: 'h24', note: '', readAt: { local: '2027-01-20T10:00', timeZone: 'UTC' },
    metrics: values({ reach: 1 })
  }
  const missed = Object.fromEntries(METRICS.map((metric) => [metric, { quality: 'missing', reason: 'snapshotMissed' }]))
  const other = { ...base.metrics, likes: { quality: 'missing', reason: 'other' } }
  const accepts = (change: object) => snapshotInput.safeParse({ ...base, ...change }).success
  expect(accepts({})).toBe(true)
  expect(accepts({ readAt: null, metrics: missed })).toBe(true)
  expect(accepts({ readAt: null })).toBe(false)
  expect(accepts({ metrics: missed })).toBe(false)
  expect(accepts({ metrics: other })).toBe(false)
  expect(accepts({ metrics: other, note: 'The app showed an error.' })).toBe(true)
  for (const likes of [{ quality: 'actual' }, { quality: 'actual', value: -1 }, { quality: 'actual', value: 1.5 }, { quality: 'missing' }, { quality: 'missing', value: 0 }]) {
    expect(accepts({ metrics: { ...base.metrics, likes } })).toBe(false)
  }
})
