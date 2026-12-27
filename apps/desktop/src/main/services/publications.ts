import { and, desc, eq } from 'drizzle-orm'
import {
  METRICS, parsePermalink, snapshotRange, type ApprovedVersion, type MetricSnapshot, type MetricValue, type MetricValues,
  type Publication, type PublicationInput, type PublicationLibrary, type SnapshotInput
} from '../../shared/publications'
import { contentVersions, editorialReviews, metricSnapshots, metricValues, publicationAccounts, publications } from '../storage/schema'
import type { Database, Store } from '../storage/store'
import { requireWorkspace } from './drafts'
import { resolvePlannedTime } from './editorial-time'
import { StudioFailure } from './studio-media'
import { requireAccount } from './workspaces'

type Reader = Pick<Database, 'select'>

const MINUTE = 60 * 1000

function toMetric({ value, quality, reason }: typeof metricValues.$inferSelect): MetricValue {
  // The CHECK on metric_values guarantees a value or a reason.
  return quality === 'missing' ? { quality, reason: reason! } : { quality, value: value! }
}

/** Newest first, grouped by publication and window. */
function readSnapshots(db: Reader, workspaceId: string): Map<string, Publication['snapshots']> {
  const rows = db.select({ snapshot: metricSnapshots, item: metricValues }).from(metricSnapshots)
    .innerJoin(metricValues, and(eq(metricValues.snapshotId, metricSnapshots.id), eq(metricValues.workspaceId, metricSnapshots.workspaceId)))
    .where(eq(metricSnapshots.workspaceId, workspaceId)).orderBy(desc(metricSnapshots.revision)).all()
  const byId = new Map<string, MetricSnapshot>()
  const byPublication = new Map<string, Publication['snapshots']>()
  for (const { snapshot: { id, publicationId, window, readAt, source, note, createdAt }, item } of rows) {
    let snapshot = byId.get(id)
    if (!snapshot) {
      snapshot = { id, readAt, source, note, savedAt: createdAt, metrics: {} as MetricValues }
      byId.set(id, snapshot)
      const windows = byPublication.get(publicationId) ?? { h24: [], h72: [], d7: [] }
      windows[window].push(snapshot)
      byPublication.set(publicationId, windows)
    }
    snapshot.metrics[item.metric] = toMetric(item)
  }
  return byPublication
}

function readApproved(db: Reader, workspaceId: string) {
  return db.select({ review: editorialReviews, version: contentVersions }).from(editorialReviews)
    .innerJoin(contentVersions, and(eq(contentVersions.id, editorialReviews.versionId), eq(contentVersions.workspaceId, editorialReviews.workspaceId)))
    .where(and(eq(editorialReviews.workspaceId, workspaceId), eq(editorialReviews.decision, 'approved')))
    .orderBy(desc(editorialReviews.decidedAt), desc(editorialReviews.attempt)).all()
}

export function listPublications(store: Store, workspaceId: string): PublicationLibrary {
  return store.db.transaction((tx) => {
    requireWorkspace(tx, workspaceId)
    const snapshots = readSnapshots(tx, workspaceId)
    const reviews = readApproved(tx, workspaceId)
    const byReview = new Map(reviews.map((row) => [row.review.id, row]))
    const rows = tx.select().from(publications).where(eq(publications.workspaceId, workspaceId))
      .orderBy(desc(publications.publishedAt), desc(publications.id)).all()
    const accounts = new Map(tx.select().from(publicationAccounts).where(eq(publicationAccounts.workspaceId, workspaceId)).all()
      .map(({ publicationId, accountId }) => [publicationId, accountId]))
    const recorded = new Set(rows.map(({ reviewId }) => reviewId))
    return {
      publications: rows.map(({ id, reviewId, permalink, publishedAt, timeZone, boosted }): Publication => {
        const { review, version } = byReview.get(reviewId)!
        return {
          id, reviewId, draftId: review.contentId, revision: version.number, caption: version.caption, format: version.format,
          permalink, publishedAt, timeZone, boosted, accountId: accounts.get(id) ?? null,
          snapshots: snapshots.get(id) ?? { h24: [], h72: [], d7: [] }
        }
      }),
      approved: reviews.map(({ review, version }): ApprovedVersion => ({
        reviewId: review.id, revision: version.number, caption: version.caption, approvedAt: review.decidedAt!, recorded: recorded.has(review.id),
        accountId: review.accountId
      }))
    }
  })
}

/**
 * Records a post published by hand. The approval may be superseded by a later edit or an archived draft: the post is
 * live anyway, and it must have been approved when it went out.
 */
export function recordPublication(store: Store, workspaceId: string, input: PublicationInput, now = Date.now()): PublicationLibrary {
  const link = parsePermalink(input.permalink)
  if (!link) throw new StudioFailure('permalinkInvalid')
  const published = resolvePlannedTime(input.publishedAt)!
  store.db.transaction((tx) => {
    requireWorkspace(tx, workspaceId)
    const review = tx.select().from(editorialReviews)
      .where(and(eq(editorialReviews.id, input.reviewId), eq(editorialReviews.workspaceId, workspaceId))).get()
    if (review?.decision !== 'approved' || review.decidedAt === null) throw new StudioFailure('approvalRequired')
    // The form has no seconds, so a post published in the minute of its approval is accepted.
    if (published.at > now || published.at < Math.floor(review.decidedAt / MINUTE) * MINUTE) throw new StudioFailure('publishedTimeInvalid')
    const added = tx.insert(publications).values({
      workspaceId, reviewId: review.id, mode: 'manual', ...link, publishedAt: published.at, timeZone: published.timeZone, boosted: input.boosted
    }).onConflictDoNothing({ target: [publications.workspaceId, publications.shortcode] }).returning({ id: publications.id }).get()
    if (!added) throw new StudioFailure('permalinkTaken')
    if (input.accountId) linkAccount(tx, workspaceId, added.id, input.accountId)
  }, { behavior: 'immediate' })
  return listPublications(store, workspaceId)
}

const scoped = (workspaceId: string, id: string) => and(eq(publications.id, id), eq(publications.workspaceId, workspaceId))

export function removePublication(store: Store, workspaceId: string, publicationId: string): PublicationLibrary {
  store.db.transaction((tx) => {
    const metrics = tx.select({ id: metricSnapshots.id }).from(metricSnapshots)
      .where(and(eq(metricSnapshots.publicationId, publicationId), eq(metricSnapshots.workspaceId, workspaceId))).get()
    if (metrics) throw new StudioFailure('publicationHasMetrics')
    if (!tx.delete(publications).where(scoped(workspaceId, publicationId)).returning({ id: publications.id }).get()) {
      throw new StudioFailure('publicationMissing')
    }
  }, { behavior: 'immediate' })
  return listPublications(store, workspaceId)
}

export function setPublicationBoosted(store: Store, workspaceId: string, publicationId: string, boosted: boolean): PublicationLibrary {
  const row = store.db.update(publications).set({ boosted }).where(scoped(workspaceId, publicationId)).returning({ id: publications.id }).get()
  if (!row) throw new StudioFailure('publicationMissing')
  return listPublications(store, workspaceId)
}

function linkAccount(db: Pick<Database, 'select' | 'insert'>, workspaceId: string, publicationId: string, accountId: string): void {
  requireAccount(db, workspaceId, accountId)
  db.insert(publicationAccounts).values({ publicationId, workspaceId, accountId })
    .onConflictDoUpdate({ target: publicationAccounts.publicationId, set: { accountId } }).run()
}

export function setPublicationAccount(
  store: Store, workspaceId: string, publicationId: string, accountId: string | null
): PublicationLibrary {
  store.db.transaction((tx) => {
    if (!tx.select({ id: publications.id }).from(publications).where(scoped(workspaceId, publicationId)).get()) {
      throw new StudioFailure('publicationMissing')
    }
    if (accountId) linkAccount(tx, workspaceId, publicationId, accountId)
    else tx.delete(publicationAccounts).where(eq(publicationAccounts.publicationId, publicationId)).run()
  }, { behavior: 'immediate' })
  return listPublications(store, workspaceId)
}

/** Adds the next revision. The caller has checked the publication and the window in the same transaction. */
export function insertSnapshot(
  tx: Pick<Database, 'select' | 'insert'>,
  snapshot: Pick<typeof metricSnapshots.$inferInsert, 'workspaceId' | 'publicationId' | 'window' | 'readAt' | 'source' | 'note'>,
  metrics: MetricValues
): void {
  const { workspaceId, publicationId, window } = snapshot
  const last = tx.select({ revision: metricSnapshots.revision }).from(metricSnapshots)
    .where(and(eq(metricSnapshots.publicationId, publicationId), eq(metricSnapshots.workspaceId, workspaceId), eq(metricSnapshots.window, window)))
    .orderBy(desc(metricSnapshots.revision)).get()
  const { id } = tx.insert(metricSnapshots).values({ ...snapshot, revision: (last?.revision ?? 0) + 1 }).returning({ id: metricSnapshots.id }).get()
  tx.insert(metricValues).values(METRICS.map((metric) => {
    const item = metrics[metric]
    return item.quality === 'missing'
      ? { snapshotId: id, workspaceId, metric, quality: item.quality, reason: item.reason }
      : { snapshotId: id, workspaceId, metric, quality: item.quality, value: item.value }
  })).run()
}

/** Adds the next revision of a snapshot. `input` has passed `snapshotInput`: a null `readAt` carries only missed values. */
export function saveMetricSnapshot(store: Store, workspaceId: string, input: SnapshotInput, now = Date.now()): PublicationLibrary {
  const { publicationId, window, note } = input
  const readAt = resolvePlannedTime(input.readAt)?.at ?? null
  store.db.transaction((tx) => {
    const publication = tx.select().from(publications).where(scoped(workspaceId, publicationId)).get()
    if (!publication) throw new StudioFailure('publicationMissing')
    const { from, to } = snapshotRange(window, publication.publishedAt)
    if (readAt === null ? now <= to : readAt < from || readAt > to || readAt > now) {
      throw new StudioFailure(readAt === null ? 'snapshotStillOpen' : 'snapshotOutsideWindow')
    }
    insertSnapshot(tx, { workspaceId, publicationId, window, readAt, source: 'manual', note }, input.metrics)
  }, { behavior: 'immediate' })
  return listPublications(store, workspaceId)
}
