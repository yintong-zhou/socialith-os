import { z } from 'zod'
import { editorialPlan } from './editorial'
import { studioId, type ContentFormat } from './studio'

// Manual publications and their metric snapshots (YIN-49). Definitions and windows: docs/EXPERIMENTS.md, sections 1 and 2.

export const METRICS = ['reach', 'likes', 'comments', 'saves', 'shares', 'follows'] as const
export type Metric = typeof METRICS[number]
export const METRIC_SOURCES = ['manual', 'api', 'synthetic'] as const
export type MetricSource = typeof METRIC_SOURCES[number]
export const METRIC_QUALITIES = ['actual', 'estimated', 'missing'] as const
export const MISSING_REASONS = ['belowMinimum', 'notOffered', 'notShownYet', 'snapshotMissed', 'other'] as const
export type MissingReason = typeof MISSING_REASONS[number]

/** Meta labels reach as estimated, and follows per post are credited by Meta in a way it does not explain. */
export const defaultQuality = (metric: Metric): 'actual' | 'estimated' => metric === 'reach' || metric === 'follows' ? 'estimated' : 'actual'

const HOUR = 60 * 60 * 1000
export const SNAPSHOT_WINDOWS = ['h24', 'h72', 'd7'] as const
export type SnapshotWindow = typeof SNAPSHOT_WINDOWS[number]
const windowHours: Record<SnapshotWindow, readonly [number, number]> = { h24: [22, 26], h72: [66, 78], d7: [156, 180] }

/** When a snapshot may be read, both ends included. */
export function snapshotRange(window: SnapshotWindow, publishedAt: number): { from: number; to: number } {
  const [from, to] = windowHours[window]
  return { from: publishedAt + from * HOUR, to: publishedAt + to * HOUR }
}

/** The post code and one canonical address for it. Null for anything that is not a public Instagram post address. */
export function parsePermalink(input: string): { shortcode: string; permalink: string } | null {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !/^(www\.)?instagram\.com$/.test(url.hostname)) return null
  // Instagram also writes the account name before the post: /name/p/CODE/. The same code opens under /p/ and /reel/.
  const match = /^\/(?:[\w.]{1,30}\/)?(p|reel|reels|tv)\/([\w-]{5,64})\/?$/.exec(url.pathname)
  if (!match) return null
  const shortcode = match[2]!
  return { shortcode, permalink: `https://www.instagram.com/${match[1] === 'p' ? 'p' : 'reel'}/${shortcode}/` }
}

const metricValue = z.discriminatedUnion('quality', [
  z.strictObject({ quality: z.enum(['actual', 'estimated']), value: z.int().nonnegative() }),
  z.strictObject({ quality: z.literal('missing'), reason: z.enum(MISSING_REASONS) })
])
export type MetricValue = z.infer<typeof metricValue>
export type MetricValues = Record<Metric, MetricValue>

export const publicationInput = z.strictObject({
  reviewId: studioId,
  permalink: z.string().trim().min(1).max(500),
  publishedAt: editorialPlan.unwrap(),
  boosted: z.boolean(),
  /** The account of the workspace the post went out on. */
  accountId: studioId.optional()
})
export type PublicationInput = z.infer<typeof publicationInput>

export const snapshotInput = z.strictObject({
  publicationId: studioId,
  window: z.enum(SNAPSHOT_WINDOWS),
  /** Null records a missed snapshot: nobody read the numbers inside the window. */
  readAt: editorialPlan,
  metrics: z.strictObject({
    reach: metricValue, likes: metricValue, comments: metricValue, saves: metricValue, shares: metricValue, follows: metricValue
  }),
  note: z.string().trim().max(1000)
}).superRefine(({ readAt, metrics, note }, context) => {
  const reasons = METRICS.map((metric) => metrics[metric]).map((item) => item.quality === 'missing' ? item.reason : null)
  // A missed snapshot has no values, and a snapshot that was read cannot be missed.
  if (reasons.some((reason) => (reason === 'snapshotMissed') !== (readAt === null))) context.addIssue({ code: 'custom', message: 'Missed snapshot mismatch' })
  if (reasons.includes('other') && !note) context.addIssue({ code: 'custom', message: 'Explain the missing value in the note' })
})
export type SnapshotInput = z.infer<typeof snapshotInput>

export type MetricSnapshot = {
  id: string
  readAt: number | null
  source: MetricSource
  metrics: MetricValues
  note: string
  savedAt: number
}
export type Publication = {
  id: string
  reviewId: string
  draftId: string
  revision: number
  caption: string
  format: ContentFormat | null
  permalink: string
  publishedAt: number
  timeZone: string
  boosted: boolean
  accountId: string | null
  /** Newest first: the first one counts, the others are the values it corrected. */
  snapshots: Record<SnapshotWindow, MetricSnapshot[]>
}
/** An approved version that can be recorded as published, also when the draft changed or was archived later. `accountId` is the account it was approved for. */
export type ApprovedVersion = { reviewId: string; revision: number; caption: string; approvedAt: number; recorded: boolean; accountId: string | null }
export type PublicationLibrary = { publications: Publication[]; approved: ApprovedVersion[] }

export type Derived = { value: number; quality: 'actual' | 'estimated' } | { missing: 'component' | 'reachZero' }
export type DerivedMetrics = { engagement: Derived; engagementRate: Derived; saveRate: Derived; shareRate: Derived; followRate: Derived }

/** Engagement and rates (percent of reach). A missing part makes the result missing, never zero, and an estimated part makes it estimated. */
export function deriveMetrics(metrics: MetricValues): DerivedMetrics {
  function sum(names: readonly Metric[]): Derived {
    let value = 0
    let quality: 'actual' | 'estimated' = 'actual'
    for (const name of names) {
      const item = metrics[name]
      if (item.quality === 'missing') return { missing: 'component' }
      value += item.value
      if (item.quality === 'estimated') quality = 'estimated'
    }
    return { value, quality }
  }
  const reach = sum(['reach'])
  const rate = (part: Derived): Derived => {
    if ('missing' in part || 'missing' in reach) return { missing: 'component' }
    if (reach.value === 0) return { missing: 'reachZero' }
    return { value: part.value / reach.value * 100, quality: part.quality === 'estimated' ? 'estimated' : reach.quality }
  }
  const engagement = sum(['likes', 'comments', 'saves', 'shares'])
  return { engagement, engagementRate: rate(engagement), saveRate: rate(sum(['saves'])), shareRate: rate(sum(['shares'])), followRate: rate(sum(['follows'])) }
}
