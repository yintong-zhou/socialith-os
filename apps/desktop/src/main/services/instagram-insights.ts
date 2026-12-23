import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { defaultQuality, METRICS, SNAPSHOT_WINDOWS, snapshotRange, type Metric, type MetricValue, type MetricValues, type SnapshotWindow } from '../../shared/publications'
import { metricSnapshots, publicationAccounts, publications, socialAccounts } from '../storage/schema'
import type { Database, Store } from '../storage/store'
import { insertSnapshot } from './publications'
import { requireAccount } from './workspaces'

// Instagram insights for posts already recorded in a workspace (YIN-35). What Meta documents: docs/INSTAGRAM_API.md, section 2.7.
// Tested with synthetic fixtures only: no real account has been read yet (YIN-32).

const API = 'https://graph.instagram.com/v27.0/'
const PAGE_SIZE = 50
// ponytail: only the 250 media Meta lists first are searched, enough for posts up to 7.5 days old. Raise it for busier accounts.
const MAX_PAGES = 5

type InstagramError = 'tokenRejected' | 'permissionDenied' | 'rateLimited' | 'timedOut' | 'requestFailed' | 'malformedResponse'

/** Carries only a code: Meta's messages and fetch errors can quote the address, and the address holds the token. */
export class InstagramFailure extends Error {
  constructor(readonly code: InstagramError) {
    super(code)
  }
}

const numericId = z.string().regex(/^\d{1,64}$/)
const profile = z.object({ user_id: numericId, username: z.string().min(1) })
/** Meta's sample wraps the profile in `data`, while other nodes return it flat. Both are accepted until a real call settles it. */
const profileResponse = z.union([profile, z.object({ data: z.tuple([profile]) }).transform(({ data }) => data[0])])
const mediaType = z.enum(['IMAGE', 'CAROUSEL_ALBUM', 'VIDEO'])
type MediaType = z.infer<typeof mediaType>
const mediaItem = z.object({ id: numericId, media_type: mediaType })
/** Only the wanted posts are checked in full, so an unusual post elsewhere on the account cannot cost a reading. */
const mediaPage = z.object({
  data: z.array(z.looseObject({ shortcode: z.string().optional() })),
  paging: z.object({ next: z.string().optional(), cursors: z.object({ after: z.string().min(1) }).optional() }).optional()
})
const insightsResponse = z.object({
  data: z.array(z.object({
    name: z.string(), period: z.literal('lifetime'), values: z.tuple([z.object({ value: z.int().nonnegative() })])
  }))
})
type Insights = z.infer<typeof insightsResponse>['data']
const errorResponse = z.object({ error: z.object({ code: z.int() }) })

function errorFor(code: number | undefined): InstagramError {
  if (code === 190 || code === 102) return 'tokenRejected'
  if (code === 3 || code === 10 || (code !== undefined && code >= 200 && code <= 299)) return 'permissionDenied'
  if (code === 4 || code === 17 || code === 341 || code === 80002) return 'rateLimited'
  return 'requestFailed'
}

const apiName = (metric: Metric): string => metric === 'saves' ? 'saved' : metric
/**
 * Meta does not offer follows for Reels. A Reel is listed as VIDEO, and the field that names the surface
 * (`media_product_type`) is not available with Instagram Login, so every VIDEO is treated as a Reel.
 */
const isOffered = (metric: Metric, type: MediaType): boolean => metric !== 'follows' || type !== 'VIDEO'

/** A metric Meta leaves out is missing, never zero. Meta does not say why it is absent, so no other cause is claimed. */
function normalizeInsights(type: MediaType, insights: Insights): MetricValues {
  const values = new Map(insights.map((item) => [item.name, item.values[0].value]))
  const toMetric = (metric: Metric): MetricValue => {
    if (!isOffered(metric, type)) return { quality: 'missing', reason: 'notOffered' }
    const value = values.get(apiName(metric))
    return value === undefined ? { quality: 'missing', reason: 'notShownYet' } : { quality: defaultQuality(metric), value }
  }
  return Object.fromEntries(METRICS.map((metric) => [metric, toMetric(metric)])) as MetricValues
}

type ClientOptions = { fetch?: typeof globalThis.fetch; timeoutMs?: number }

/** Read-only calls for one account. Every failure is an `InstagramFailure`. */
export function instagramClient(token: string, { fetch: fetchFn = fetch, timeoutMs = 30_000 }: ClientOptions = {}) {
  async function read<T>(schema: z.ZodType<T>, path: string, params: Record<string, string>): Promise<T> {
    // Meta documents the token only as a query parameter on this host, so this address must never leave the function.
    const url = `${API}${path}?${new URLSearchParams({ ...params, access_token: token })}`
    const answer = await fetchFn(url, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) })
      .then(async (response) => ({ ok: response.ok, body: await response.json() as unknown }))
      .catch((error: unknown) => (error as Error | undefined)?.name === 'TimeoutError' ? 'timedOut' as const : 'requestFailed' as const)
    if (typeof answer === 'string') throw new InstagramFailure(answer)
    const failed = errorResponse.safeParse(answer.body)
    if (!answer.ok || failed.success) throw new InstagramFailure(errorFor(failed.data?.error.code))
    const parsed = schema.safeParse(answer.body)
    if (!parsed.success) throw new InstagramFailure('malformedResponse')
    return parsed.data
  }

  return {
    readProfile: () => read(profileResponse, 'me', { fields: 'user_id,username' }),

    /** Looks up the wanted posts and drops everything else the account has published (Developer Policies §6.2). */
    async findMedia(userId: string, shortcodes: ReadonlySet<string>): Promise<Map<string, { id: string; type: MediaType }>> {
      const found = new Map<string, { id: string; type: MediaType }>()
      let cursor: { after?: string } = {}
      for (let page = 0; page < MAX_PAGES; page++) {
        const { data, paging } = await read(mediaPage, `${userId}/media`, { fields: 'id,shortcode,media_type', limit: String(PAGE_SIZE), ...cursor })
        for (const row of data) {
          if (row.shortcode === undefined || !shortcodes.has(row.shortcode)) continue
          const item = mediaItem.safeParse(row)
          if (!item.success) throw new InstagramFailure('malformedResponse')
          found.set(row.shortcode, { id: item.data.id, type: item.data.media_type })
        }
        if (found.size === shortcodes.size || !paging?.next) break
        // `next` holds the token and an address chosen by the response, so only the cursor is used.
        if (!paging.cursors) throw new InstagramFailure('malformedResponse')
        cursor = { after: paging.cursors.after }
      }
      return found
    },

    /** Asks only for the metrics Meta lists for this type: one it does not support can fail the whole request. */
    async readMetrics({ id, type }: { id: string; type: MediaType }): Promise<MetricValues> {
      const metric = METRICS.filter((name) => isOffered(name, type)).map(apiName).join(',')
      return normalizeInsights(type, (await read(insightsResponse, `${id}/insights`, { metric })).data)
    }
  }
}

export type InsightsOutcome = 'saved' | 'windowClosed' | 'notLinked' | 'alreadyRecorded' | 'accountMismatch' | 'mediaNotFound' | 'noData' | InstagramError
export type InsightsResult = { publicationId: string; outcome: InsightsOutcome }

/** The window to fill at `at`, or why nothing may be written. */
function checkSnapshot(
  db: Pick<Database, 'select'>, accountId: string, { id, workspaceId, publishedAt }: typeof publications.$inferSelect, at: number
): { window: SnapshotWindow } | { outcome: InsightsOutcome } {
  const window = SNAPSHOT_WINDOWS.find((item) => {
    const { from, to } = snapshotRange(item, publishedAt)
    return at >= from && at <= to
  })
  if (!window) return { outcome: 'windowClosed' }
  const link = db.select().from(publicationAccounts).where(and(eq(publicationAccounts.publicationId, id), eq(publicationAccounts.workspaceId, workspaceId))).get()
  if (link?.accountId !== accountId) return { outcome: 'notLinked' }
  // Any earlier reading wins, so a second run writes nothing and a manual reading is never superseded.
  const existing = db.select({ id: metricSnapshots.id }).from(metricSnapshots).where(and(
    eq(metricSnapshots.publicationId, id), eq(metricSnapshots.workspaceId, workspaceId), eq(metricSnapshots.window, window))).get()
  return existing ? { outcome: 'alreadyRecorded' } : { window }
}

type Target = { workspaceId: string; accountId: string }

function isAccount(db: Pick<Database, 'select'>, { workspaceId, accountId }: Target, username: string): boolean {
  const account = db.select({ handle: socialAccounts.handle }).from(socialAccounts)
    .where(and(eq(socialAccounts.id, accountId), eq(socialAccounts.workspaceId, workspaceId))).get()
  return account?.handle === username.toLowerCase()
}

/** Checks everything again, because the operator can change the records while the request is running. */
function saveReading(
  store: Store, target: Target, publicationId: string, username: string, metrics: MetricValues, readAt: number
): InsightsOutcome {
  const { workspaceId, accountId } = target
  return store.db.transaction((tx) => {
    if (!isAccount(tx, target, username)) return 'accountMismatch'
    const row = tx.select().from(publications).where(and(eq(publications.id, publicationId), eq(publications.workspaceId, workspaceId))).get()
    if (!row) return 'notLinked'
    const check = checkSnapshot(tx, accountId, row, readAt)
    if ('outcome' in check) return check.outcome
    insertSnapshot(tx, { workspaceId, publicationId, window: check.window, readAt, source: 'api', note: '' }, metrics)
    return 'saved'
  }, { behavior: 'immediate' })
}

/**
 * Reads the open snapshot of every post linked to the account, and reports one outcome per post recorded in the workspace.
 * The token belongs to the caller: it is not stored, returned or logged.
 */
export async function ingestInsights(
  store: Store, workspaceId: string, accountId: string, token: string, options?: ClientOptions
): Promise<InsightsResult[]> {
  requireAccount(store.db, workspaceId, accountId)
  const target = { workspaceId, accountId }
  const startedAt = Date.now()
  const outcomes = new Map<string, InsightsOutcome>()
  const due = new Map<string, string>()
  for (const row of store.db.select().from(publications).where(eq(publications.workspaceId, workspaceId)).all()) {
    const check = checkSnapshot(store.db, accountId, row, startedAt)
    if ('window' in check) due.set(row.id, row.shortcode)
    else outcomes.set(row.id, check.outcome)
  }

  async function readDue(): Promise<void> {
    const client = instagramClient(token, options)
    const { user_id: userId, username } = await client.readProfile()
    if (!isAccount(store.db, target, username)) {
      for (const id of due.keys()) outcomes.set(id, 'accountMismatch')
      return
    }
    const media = await client.findMedia(userId, new Set(due.values()))
    for (const [id, shortcode] of due) {
      const item = media.get(shortcode)
      if (!item) {
        outcomes.set(id, 'mediaNotFound')
        continue
      }
      try {
        const metrics = await client.readMetrics(item)
        // Meta's data can lag 48 hours. Saving an empty answer would fill the window and stop a later run from reading the numbers.
        const empty = METRICS.every((metric) => metrics[metric].quality === 'missing')
        outcomes.set(id, empty ? 'noData' : saveReading(store, target, id, username, metrics, Date.now()))
      } catch (error) {
        // These two concern the account, not the post: the remaining calls would fail too.
        if (!(error instanceof InstagramFailure) || error.code === 'tokenRejected' || error.code === 'rateLimited') throw error
        outcomes.set(id, error.code)
      }
    }
  }

  if (due.size > 0) {
    try {
      await readDue()
    } catch (error) {
      if (!(error instanceof InstagramFailure)) throw error
      for (const id of due.keys()) if (!outcomes.has(id)) outcomes.set(id, error.code)
    }
  }
  return [...outcomes].map(([publicationId, outcome]) => ({ publicationId, outcome }))
}
