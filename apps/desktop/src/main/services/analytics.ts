import { z } from 'zod'
import { PERFORMANCE_METRICS, performance, type PostGroup } from '../../shared/performance'
import { METRIC_SOURCES, snapshotInput, snapshotRange, type Publication, type SnapshotWindow } from '../../shared/publications'
import { CONTENT_FORMATS, studioId } from '../../shared/studio'
import type { Store } from '../storage/store'
import { ServiceError } from './drafts'
import { listPublications } from './publications'
import { listWorkspaces } from './workspaces'

// Read-only views of the recorded posts for MCP (YIN-73). Rules: docs/EXPERIMENTS.md, section 2.

const iso = z.iso.datetime()
const count = z.int().nonnegative()
const date = (time: number): string => new Date(time).toISOString()
const dateOrNull = (time: number | null): string | null => time === null ? null : date(time)

export const publicationsInput = z.strictObject({ limit: z.int().min(1).max(100).default(20), offset: z.int().min(0).max(100_000).default(0) })
export const performanceInput = z.strictObject({ days: z.int().min(1).max(365).default(30), accountId: studioId.optional() })

const snapshotOutput = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal('recorded'), source: z.enum(METRIC_SOURCES),
    /** Null when the operator recorded that nobody read the numbers in time. */
    readAt: iso.nullable(), note: z.string(), metrics: snapshotInput.shape.metrics
  }),
  z.strictObject({ state: z.enum(['notOpenYet', 'open', 'closedWithoutReading']) })
])
export const publicationsOutput = z.strictObject({
  total: count,
  publications: z.array(z.strictObject({
    id: z.string(), draftId: z.string(), revision: z.int().positive(), caption: z.string(), format: z.enum(CONTENT_FORMATS).nullable(),
    permalink: z.string(), publishedAt: iso, timeZone: z.string(), boosted: z.boolean(),
    account: z.strictObject({ id: z.string(), handle: z.string() }).nullable(),
    snapshots: z.strictObject({ h24: snapshotOutput, h72: snapshotOutput, d7: snapshotOutput })
  }))
})

const metricOutput = z.discriminatedUnion('combinable', [
  z.strictObject({
    combinable: z.literal(true),
    series: z.array(z.strictObject({
      source: z.enum(['manual', 'api']), median: z.number().nonnegative(), n: z.int().positive(), quality: z.enum(['actual', 'estimated']),
      /** The newest of the `n` readings. */
      lastReadAt: iso.nullable()
    })),
    missing: count, missingBecause: z.strictObject({ noSnapshot: count, noValue: count, reachZero: count })
  }),
  z.strictObject({ combinable: z.literal(false) })
])
const groupOutput = z.strictObject({
  posts: count, pending: count, lastReadAt: iso.nullable(), metrics: z.record(z.enum(PERFORMANCE_METRICS), metricOutput)
})
export const performanceOutput = z.strictObject({
  days: count, accountId: z.string().nullable(), total: groupOutput,
  groupedBy: z.enum(['account', 'format']),
  /** `key` is an account id or a format, or null for the posts that have none. */
  groups: z.array(groupOutput.extend({ key: z.string().nullable(), handle: z.string().optional() })),
  excluded: z.strictObject({ boosted: count, synthetic: count }),
  unassigned: count
})

/** The accounts of this workspace only: `listWorkspaces` returns every workspace. */
const accountsOf = (store: Store, workspaceId: string) => listWorkspaces(store).find(({ id }) => id === workspaceId)?.accounts ?? []

function snapshotView(post: Publication, window: SnapshotWindow, now: number): z.input<typeof snapshotOutput> {
  const [current] = post.snapshots[window]
  if (current) {
    const { source, readAt, note, metrics } = current
    return { state: 'recorded', source, readAt: dateOrNull(readAt), note, metrics }
  }
  const { from, to } = snapshotRange(window, post.publishedAt)
  return { state: now < from ? 'notOpenYet' : now <= to ? 'open' : 'closedWithoutReading' }
}

export function publicationsView(
  store: Store, workspaceId: string, { limit, offset }: z.output<typeof publicationsInput>, now = Date.now()
): z.input<typeof publicationsOutput> {
  const { publications } = listPublications(store, workspaceId)
  const accounts = accountsOf(store, workspaceId)
  return {
    total: publications.length,
    publications: publications.slice(offset, offset + limit).map((post) => {
      const { id, draftId, revision, caption, format, permalink, publishedAt, timeZone, boosted, accountId } = post
      const account = accounts.find((item) => item.id === accountId)
      return {
        id, draftId, revision, caption, format, permalink, publishedAt: date(publishedAt), timeZone, boosted,
        account: account ? { id: account.id, handle: account.handle } : null,
        snapshots: { h24: snapshotView(post, 'h24', now), h72: snapshotView(post, 'h72', now), d7: snapshotView(post, 'd7', now) }
      }
    })
  }
}

function groupView({ posts, pending, readAt, metrics }: PostGroup): z.input<typeof groupOutput> {
  const metric = (name: typeof PERFORMANCE_METRICS[number]): z.input<typeof metricOutput> => {
    const summary = metrics[name]
    // Left out by `performance`: said explicitly, so that nobody reads it as missing.
    if (!summary) return { combinable: false }
    return {
      combinable: true, missing: summary.missing, missingBecause: summary.causes,
      series: summary.series.map(({ source, median, n, estimated, readAt }) =>
        ({ source, median, n, quality: estimated ? 'estimated' : 'actual', lastReadAt: dateOrNull(readAt) }))
    }
  }
  return {
    posts, pending, lastReadAt: dateOrNull(readAt),
    metrics: {
      engagement: metric('engagement'), reach: metric('reach'), engagementRate: metric('engagementRate'),
      saveRate: metric('saveRate'), shareRate: metric('shareRate')
    }
  }
}

export function performanceView(
  store: Store, workspaceId: string, input: z.output<typeof performanceInput>
): z.input<typeof performanceOutput> {
  const { days } = input
  const accountId = input.accountId ?? null
  const { publications } = listPublications(store, workspaceId)
  const accounts = accountsOf(store, workspaceId)
  // `performance` would answer an unknown account with an empty result.
  if (accountId !== null && !accounts.some(({ id }) => id === accountId)) throw new ServiceError('NOT_FOUND', 'Account not found')
  const { total, groups, boosted, synthetic, unassigned } = performance(publications, accounts.map(({ id }) => id), accountId, days, Date.now())
  return {
    days, accountId, total: groupView(total), groupedBy: accountId === null ? 'account' : 'format',
    groups: groups.map(({ key, ...group }) => {
      const handle = accounts.find(({ id }) => id === key)?.handle
      return { key, ...(handle !== undefined && { handle }), ...groupView(group) }
    }),
    excluded: { boosted, synthetic }, unassigned
  }
}
