import { createHash } from 'node:crypto'
import { and, desc, eq, inArray } from 'drizzle-orm'
import type {
  EditorialDecision, EditorialDetail, EditorialDraftRef, EditorialEntry,
  EditorialPlan, EditorialReview, EditorialReviewRef, PlannedTime
} from '../../shared/editorial'
import type { StudioDraft } from '../../shared/studio'
import { assets, contentVersions, editorialReviews, publications } from '../storage/schema'
import type { Database, Store } from '../storage/store'
import { getWorkspace, listDrafts, readDraft, ServiceError } from './drafts'
import { resolvePlannedTime } from './editorial-time'
import { moveSlotOfDraft, slotTime } from './plan-slots'
import { exportStudioPackage, prepareStudioPackage, studioAsset } from './studio'
import { StudioFailure } from './studio-media'

type Reader = Pick<Database, 'select'>
type ReviewRow = typeof editorialReviews.$inferSelect
type LiveVersion = PlannedTime & { versionId: string; revision: number }

function scopedReviews(db: Reader, workspaceId: string, draftId?: string) {
  return db.select({ review: editorialReviews, revision: contentVersions.number }).from(editorialReviews)
    .innerJoin(contentVersions, and(eq(contentVersions.id, editorialReviews.versionId),
      eq(contentVersions.workspaceId, editorialReviews.workspaceId)))
    .where(and(eq(editorialReviews.workspaceId, workspaceId), draftId === undefined ? undefined : eq(editorialReviews.contentId, draftId)))
    .orderBy(desc(editorialReviews.attempt))
}

function reviewTime({ plannedAt, timeZone }: ReviewRow): PlannedTime | null {
  return plannedAt !== null && timeZone !== null ? { at: plannedAt, timeZone } : null
}

function reviewDto(review: ReviewRow, revision: number): EditorialReview {
  const { id, versionId, decision, decidedAt, createdAt: submittedAt } = review
  return { id, versionId, revision, decision, decidedAt, submittedAt, planned: reviewTime(review) }
}

/**
 * Versions that are already live by draft, the last published first, so the calendar does not offer the same post for publishing
 * again. By version, not by review: a new planned time adds a review of the same version.
 */
function liveVersions(db: Reader, workspaceId: string): Map<string, LiveVersion[]> {
  const rows = db.select({
    draftId: editorialReviews.contentId, versionId: editorialReviews.versionId, revision: contentVersions.number,
    at: publications.publishedAt, timeZone: publications.timeZone
  }).from(publications)
    .innerJoin(editorialReviews, and(eq(editorialReviews.id, publications.reviewId), eq(editorialReviews.workspaceId, publications.workspaceId)))
    .innerJoin(contentVersions, and(eq(contentVersions.id, editorialReviews.versionId), eq(contentVersions.workspaceId, editorialReviews.workspaceId)))
    .where(eq(publications.workspaceId, workspaceId)).orderBy(desc(publications.publishedAt)).all()
  const live = new Map<string, LiveVersion[]>()
  for (const { draftId, ...version } of rows) live.set(draftId, [...(live.get(draftId) ?? []), version])
  return live
}

function editorialEntry(draft: StudioDraft, live: LiveVersion[] = [], last?: EditorialReview): EditorialEntry {
  const { id: versionId, number: revision, caption } = draft.version
  const review = last?.versionId === versionId ? last : null
  const published = live.find((version) => version.versionId === versionId)
  const status = published ? 'published'
    : review?.decision === 'approved' ? 'approved' : review?.decision === null ? 'inReview' : 'draft'
  const earlier = live.find((version) => version.versionId !== versionId)
  const publishedBefore = earlier ? { at: earlier.at, timeZone: earlier.timeZone, revision: earlier.revision } : null
  // The plan of a version that already went out says nothing about the next one.
  const planned = last && !live.some((version) => version.versionId === last.versionId) ? last.planned : null
  const time = published ? { at: published.at, timeZone: published.timeZone } : planned
  return { draftId: draft.id, versionId, revision, caption, status, review, time, publishedBefore }
}

export function listEditorialCalendar(store: Store, workspaceId: string): EditorialEntry[] {
  getWorkspace(store, workspaceId)
  const latest = new Map<string, EditorialReview>()
  for (const { review, revision } of scopedReviews(store.db, workspaceId).all()) {
    if (!latest.has(review.contentId)) latest.set(review.contentId, reviewDto(review, revision))
  }
  const live = liveVersions(store.db, workspaceId)
  return listDrafts(store, workspaceId).map((draft) => editorialEntry(draft, live.get(draft.id), latest.get(draft.id)))
}

function draftAssets(db: Reader, draft: StudioDraft) {
  if (!draft.version.assetIds.length) return []
  const rows = db.select().from(assets)
    .where(and(eq(assets.workspaceId, draft.workspaceId), inArray(assets.id, draft.version.assetIds))).all()
  const byId = new Map(rows.map((asset) => [asset.id, asset]))
  return draft.version.assetIds.map((id) => {
    const asset = byId.get(id)
    if (!asset) throw new StudioFailure('assetMissing')
    return asset
  })
}

function activeDraft(db: Reader, workspaceId: string, draftId: string): StudioDraft {
  const draft = readDraft(db, workspaceId, draftId)
  if (draft.archivedAt !== null) throw new ServiceError('ARCHIVED', 'Draft is archived')
  return draft
}

export function readEditorialDetail(store: Store, workspaceId: string, draftId: string): EditorialDetail {
  return store.db.transaction((tx) => {
    const draft = activeDraft(tx, workspaceId, draftId)
    const history = scopedReviews(tx, workspaceId, draftId).all().map(({ review, revision }) => reviewDto(review, revision))
    return { entry: editorialEntry(draft, liveVersions(tx, workspaceId).get(draftId), history[0]), version: draft.version, assets: draftAssets(tx, draft).map(studioAsset), history,
      slotTime: slotTime(tx, workspaceId, draftId) }
  })
}

function checkVersion(db: Reader, workspaceId: string, ref: EditorialDraftRef): StudioDraft {
  const draft = activeDraft(db, workspaceId, ref.draftId)
  if (draft.version.id !== ref.versionId) throw new StudioFailure('reviewChanged')
  return draft
}

function fingerprint(db: Reader, draft: StudioDraft, planned: PlannedTime | null): string {
  const { id, caption, script, format, mediaProvenance } = draft.version
  const media = draftAssets(db, draft).map(({ id: assetId, sha256 }) => {
    const source = mediaProvenance?.[assetId]
    return source ? [assetId, sha256, source] : [assetId, sha256]
  })
  const snapshot = [
    1, 'instagram-manual', draft.workspaceId, draft.id, id, caption, script, format, media, planned?.at ?? null, planned?.timeZone ?? null
  ]
  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')
}

export async function submitEditorialReview(store: Store, workspaceId: string, ref: EditorialDraftRef, input: EditorialPlan): Promise<EditorialDetail> {
  const planned = resolvePlannedTime(input)
  checkVersion(store.db, workspaceId, ref)
  await prepareStudioPackage(store, workspaceId, ref.draftId, ref.versionId)
  store.db.transaction((tx) => {
    const draft = checkVersion(tx, workspaceId, ref)
    if (planned) moveSlotOfDraft(tx, workspaceId, draft.id, planned)
    const last = scopedReviews(tx, workspaceId, draft.id).get()?.review
    const digest = fingerprint(tx, draft, planned)
    if (last?.fingerprint === digest && last.decision !== 'changesRequested') return
    tx.insert(editorialReviews).values({
      workspaceId, contentId: draft.id, versionId: draft.version.id, fingerprint: digest,
      attempt: (last?.attempt ?? 0) + 1, plannedAt: planned?.at ?? null, timeZone: planned?.timeZone ?? null
    }).run()
  }, { behavior: 'immediate' })
  return readEditorialDetail(store, workspaceId, ref.draftId)
}

function currentReview(db: Reader, workspaceId: string, ref: EditorialReviewRef): { draft: StudioDraft; review: ReviewRow } {
  const draft = checkVersion(db, workspaceId, ref)
  const review = scopedReviews(db, workspaceId, ref.draftId).get()?.review
  if (review?.id !== ref.reviewId || review.versionId !== ref.versionId ||
      review.fingerprint !== fingerprint(db, draft, reviewTime(review))) throw new StudioFailure('reviewChanged')
  return { draft, review }
}

export async function decideEditorialReview(
  store: Store, workspaceId: string, ref: EditorialReviewRef, decision: EditorialDecision,
  confirmApproval: (details: { workspaceName: string; version: StudioDraft['version']; planned: PlannedTime | null }) => Promise<boolean>
): Promise<EditorialDetail | null> {
  const { draft, review } = currentReview(store.db, workspaceId, ref)
  if (review.decision !== null) throw new StudioFailure('reviewChanged')
  if (decision === 'approved') {
    const workspaceName = getWorkspace(store, workspaceId).name
    if (!await confirmApproval({ workspaceName, version: draft.version, planned: reviewTime(review) })) return null
  }
  store.db.transaction((tx) => {
    const { review } = currentReview(tx, workspaceId, ref)
    if (review.decision !== null) throw new StudioFailure('reviewChanged')
    tx.update(editorialReviews).set({ decision, decidedAt: Date.now() }).where(eq(editorialReviews.id, review.id)).run()
  }, { behavior: 'immediate' })
  return readEditorialDetail(store, workspaceId, ref.draftId)
}

function requireManualApproval(db: Reader, workspaceId: string, ref: EditorialReviewRef): ReviewRow {
  const { review } = currentReview(db, workspaceId, ref)
  if (review.decision !== 'approved') throw new StudioFailure('approvalRequired')
  return review
}

/** The caption the operator copies to post by hand: only the approved version has one. */
export function approvedCaption(store: Store, workspaceId: string, ref: EditorialReviewRef): string {
  requireManualApproval(store.db, workspaceId, ref)
  return readDraft(store.db, workspaceId, ref.draftId).version.caption
}

export async function exportApprovedPackage(
  store: Store, workspaceId: string, ref: EditorialReviewRef, chooseDirectory: () => Promise<string | undefined>
): Promise<{ folder: string } | null> {
  requireManualApproval(store.db, workspaceId, ref)
  const prepared = await prepareStudioPackage(store, workspaceId, ref.draftId, ref.versionId)
  requireManualApproval(store.db, workspaceId, ref)
  const directory = await chooseDirectory()
  if (!directory) return null
  const { id, plannedAt, timeZone } = requireManualApproval(store.db, workspaceId, ref)
  return exportStudioPackage(store, prepared, directory, {
    reviewId: id, plannedAt, timeZone,
    finalize: (install) => store.db.transaction((tx) => {
      requireManualApproval(tx, workspaceId, ref)
      install()
    }, { behavior: 'immediate' })
  })
}
