import { deriveMetrics, snapshotRange, type Derived, type MetricSource, type Publication } from './publications'
import { CONTENT_FORMATS, type ContentFormat } from './studio'

// Medians of the 7-day snapshots for the Overview. Rules: docs/EXPERIMENTS.md, sections 2 and 5.

export const PERFORMANCE_METRICS = ['engagement', 'reach', 'engagementRate', 'saveRate', 'shareRate'] as const
export type PerformanceMetric = typeof PERFORMANCE_METRICS[number]
export type ReadingSource = Exclude<MetricSource, 'synthetic'>

/** One source only: manual and API readings are never compared. `estimated` when at least one of the `n` values is. */
export type MetricSeries = {
  source: ReadingSource; median: number; n: number; estimated: boolean
  /** The newest reading among the `n` values. */
  readAt: number | null
}
/** Why a value is missing: the window closed without a snapshot, the snapshot lacks the value, or a rate of a reach of 0. */
export type MissingCauses = { noSnapshot: number; noValue: number; reachZero: number }
/** `missing` is the sum of its causes. */
export type MetricSummary = { series: MetricSeries[]; missing: number; causes: MissingCauses }
export type PostGroup = {
  posts: number
  /** Posts without a 7-day snapshot that can still get one. For each metric, the values, `missing` and `pending` add up to `posts`. */
  pending: number
  /** The newest reading among the posts. */
  readAt: number | null
  /** A metric is absent when the posts can come from different accounts and it depends on reach. */
  metrics: Partial<Record<PerformanceMetric, MetricSummary>>
}
export type Performance = {
  total: PostGroup
  /** Accounts, or the formats of the selected account. A null key holds the posts that have none. */
  groups: (PostGroup & { key: string | null })[]
  boosted: number
  synthetic: number
  /** Posts of the period without an account, whatever account is selected. */
  unassigned: number
}

const DAY = 24 * 60 * 60 * 1000

const newest = (readings: { readAt: number | null }[]): number | null =>
  readings.reduce<number | null>((latest, { readAt }) => readAt !== null && readAt > (latest ?? 0) ? readAt : latest, null)

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

function summarize(posts: Publication[], now: number, sameAccount: boolean): PostGroup {
  const unread = posts.filter(({ snapshots }) => !snapshots.d7[0])
  const pending = unread.filter(({ publishedAt }) => now <= snapshotRange('d7', publishedAt).to).length
  const readings = posts.flatMap(({ snapshots: { d7: [snapshot] } }) => {
    if (!snapshot || snapshot.source === 'synthetic') return []
    const { reach } = snapshot.metrics
    const values: Record<PerformanceMetric, Derived> = {
      ...deriveMetrics(snapshot.metrics), reach: reach.quality === 'missing' ? { missing: 'component' } : reach
    }
    return [{ source: snapshot.source, readAt: snapshot.readAt, values }]
  })
  const metrics: PostGroup['metrics'] = {}
  for (const metric of PERFORMANCE_METRICS) {
    if (!sameAccount && metric !== 'engagement') continue
    const series = (['manual', 'api'] as const).flatMap((source): MetricSeries[] => {
      const present = readings.filter((reading) => reading.source === source)
        .flatMap(({ readAt, values: { [metric]: item } }) => 'missing' in item ? [] : [{ ...item, readAt }])
      if (!present.length) return []
      return [{
        source, n: present.length, median: median(present.map(({ value }) => value)),
        estimated: present.some(({ quality }) => quality === 'estimated'), readAt: newest(present)
      }]
    })
    const because = (cause: 'component' | 'reachZero') =>
      readings.filter(({ values: { [metric]: item } }) => 'missing' in item && item.missing === cause).length
    const causes = { noSnapshot: unread.length - pending, noValue: because('component'), reachZero: because('reachZero') }
    metrics[metric] = { series, missing: causes.noSnapshot + causes.noValue + causes.reachZero, causes }
  }
  return { posts: posts.length, pending, readAt: newest(readings), metrics }
}

/**
 * Posts that reached 7 days in the last `days`, or have not reached them yet. Without `selected` it compares the accounts,
 * with one it compares the formats of that account.
 */
export function performance(publications: Publication[], accountIds: string[], selected: string | null, days: number, now: number): Performance {
  const accountOf = ({ accountId }: Publication) => accountId !== null && accountIds.includes(accountId) ? accountId : null
  const recent = publications.filter(({ publishedAt }) => publishedAt + 7 * DAY >= now - days * DAY)
  const scope = selected === null ? recent : recent.filter((post) => accountOf(post) === selected)
  const organic = scope.filter(({ boosted }) => !boosted)
  const posts = organic.filter(({ snapshots }) => snapshots.d7[0]?.source !== 'synthetic')

  const keys: (string | null)[] = selected === null ? [...accountIds, null] : [...CONTENT_FORMATS, null]
  const keyOf = selected === null ? accountOf : ({ format }: Publication): ContentFormat | null => format
  const groups = keys.map((key) => ({ key, ...summarize(posts.filter((post) => keyOf(post) === key), now, selected !== null || key !== null) }))
  return {
    total: summarize(posts, now, selected !== null),
    // An account without posts stays visible. A format without posts, or an empty "none" group, says nothing.
    groups: groups.filter((group) => group.posts > 0 || (selected === null && group.key !== null)),
    boosted: scope.length - organic.length,
    synthetic: organic.length - posts.length,
    unassigned: recent.filter((post) => accountOf(post) === null).length
  }
}
