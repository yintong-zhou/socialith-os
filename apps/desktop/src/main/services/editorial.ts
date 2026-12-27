import { createHash } from 'node:crypto'
import { and, desc, eq, inArray } from 'drizzle-orm'
import type {
  EditorialDecision, EditorialDetail, EditorialDraftRef, EditorialEntry,
  EditorialPlan, EditorialReview, EditorialReviewRef, PlannedTime
} from '../../shared/editorial'
import type { StudioDraft } from '../../shared/studio'
import { assets, contentVersions, editorialReviews, publications, socialAccounts } from '../storage/schema'
import type { Database, Store } from '../storage/store'
import { getWorkspace, listDrafts, readDraft, ServiceError } from './drafts'
import { resolvePlannedTime } from './editorial-time'
import { moveSlotOfDraft, slotTime } from './plan-slots'
import { exportStudioPackage, prepareStudioPackage, studioAsset } from './studio'
import { StudioFailure } from './studio-media'
import { requireAccount } from './workspaces'

type Reader = Pick<Database, 'select'>
type ReviewRow = typeof editorialReviews.$inferSelect
type AccountRow = typeof socialAccounts.$inferSelect
/** `account` is the target as it is now: null when the review names none, or when it was removed. */
type ScopedReview = { review: ReviewRow; revision: number; account: AccountRow | null }
type LiveVersion = PlannedTime & { versionId: string; revision: number }

function scopedReviews(db: Reader, workspaceId: string, draftId?: string) {
  return db.select({ review: editorialReviews, revision: contentVersions.number, account: socialAccounts }).from(editorialReviews)
    .innerJoin(contentVersions, and(eq(contentVersions.id, editorialReviews.versionId),
      eq(contentVersions.workspaceId, editorialReviews.workspaceId)))
    .leftJoin(socialAccounts, and(eq(socialAccounts.id, editorialReviews.accountId), eq(socialAccounts.workspaceId, editorialReviews.workspaceId)))
    .where(and(eq(editorialReviews.workspaceId, workspaceId), draftId === undefined ? undefined : eq(editorialReviews.contentId, draftId)))
    .orderBy(desc(editorialReviews.attempt))
}

function reviewTime({ plannedAt, timeZone }: ReviewRow): PlannedTime | null {
  return plannedAt !== null && timeZone !== null ? { at: plannedAt, timeZone } : null
}

function reviewDto({ review, revision, account }: ScopedReview): EditorialReview {
  const { id, versionId, decision, decidedAt, createdAt: submittedAt, accountId, accountHandle: handle } = review
  return {
    id, versionId, revision, decision, decidedAt, submittedAt, planned: reviewTime(review),
    account: accountId !== null && handle !== null ? { id: accountId, handle, current: account?.handle === handle } : null
  }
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
  const published = live.find((version) => version.versionId === versionId)
  // A renamed or removed account is a change of what was sent, like a new version. Requested changes stay to be answered.
  const holds = published || !last?.account || last.account.current || last.decision === 'changesRequested'
  const review = last?.versionId === versionId && holds ? last : null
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
  for (const row of scopedReviews(store.db, workspaceId).all()) {
    if (!latest.has(row.review.contentId)) latest.set(row.review.contentId, reviewDto(row))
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
    const history = scopedReviews(tx, workspaceId, draftId).all().map(reviewDto)
    return { entry: editorialEntry(draft, liveVersions(tx, workspaceId).get(draftId), history[0]), version: draft.version, assets: draftAssets(tx, draft).map(studioAsset), history,
      slotTime: slotTime(tx, workspaceId, draftId) }
  })
}

function checkVersion(db: Reader, workspaceId: string, ref: EditorialDraftRef): StudioDraft {
  const draft = activeDraft(db, workspaceId, ref.draftId)
  if (draft.version.id !== ref.versionId) throw new StudioFailure('reviewChanged')
  return draft
}

function fingerprint(db: Reader, draft: StudioDraft, planned: PlannedTime | null, account: AccountRow | null): string {
  const { id, caption, script, format, mediaProvenance } = draft.version
  const media = draftAssets(db, draft).map(({ id: assetId, sha256 }) => {
    const source = mediaProvenance?.[assetId]
    return source ? [assetId, sha256, source] : [assetId, sha256]
  })
  const snapshot = [
    1, 'instagram-manual', draft.workspaceId, draft.id, id, caption, script, format, media, planned?.at ?? null, planned?.timeZone ?? null,
    // Only when there is one: reviews without an account keep the fingerprint they have.
    ...(account ? [[account.platform, account.id, account.handle]] : [])
  ]
  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')
}

/** The approval names an account when the workspace has any. A workspace without accounts works without one (YIN-83). */
function targetAccount(db: Reader, workspaceId: string, accountId: string | null): AccountRow | null {
  if (accountId) return requireAccount(db, workspaceId, accountId)
  if (db.select({ id: socialAccounts.id }).from(socialAccounts).where(eq(socialAccounts.workspaceId, workspaceId)).get()) {
    throw new StudioFailure('accountRequired')
  }
  return null
}

export async function submitEditorialReview(
  store: Store, workspaceId: string, ref: EditorialDraftRef, input: EditorialPlan, accountId: string | null = null
): Promise<EditorialDetail> {
  const planned = resolvePlannedTime(input)
  checkVersion(store.db, workspaceId, ref)
  await prepareStudioPackage(store, workspaceId, ref.draftId, ref.versionId)
  store.db.transaction((tx) => {
    const draft = checkVersion(tx, workspaceId, ref)
    const account = targetAccount(tx, workspaceId, accountId)
    if (planned) moveSlotOfDraft(tx, workspaceId, draft.id, planned)
    const last = scopedReviews(tx, workspaceId, draft.id).get()?.review
    const digest = fingerprint(tx, draft, planned, account)
    if (last?.fingerprint === digest && last.decision !== 'changesRequested') return
    tx.insert(editorialReviews).values({
      workspaceId, contentId: draft.id, versionId: draft.version.id, fingerprint: digest,
      attempt: (last?.attempt ?? 0) + 1, plannedAt: planned?.at ?? null, timeZone: planned?.timeZone ?? null,
      accountId: account?.id ?? null, accountHandle: account?.handle ?? null
    }).run()
  }, { behavior: 'immediate' })
  return readEditorialDetail(store, workspaceId, ref.draftId)
}

function currentReview(db: Reader, workspaceId: string, ref: EditorialReviewRef): { draft: StudioDraft; review: ReviewRow } {
  const draft = checkVersion(db, workspaceId, ref)
  const { review, account = null } = scopedReviews(db, workspaceId, ref.draftId).get() ?? {}
  // The account as it is now: once renamed or removed, the fingerprint no longer matches.
  if (review?.id !== ref.reviewId || review.versionId !== ref.versionId ||
      review.fingerprint !== fingerprint(db, draft, reviewTime(review), account)) throw new StudioFailure('reviewChanged')
  return { draft, review }
}

/** What the operator confirms. `account` is the username of the target account. */
export type ApprovalDetails = { workspaceName: string; account: string | null; version: StudioDraft['version']; planned: PlannedTime | null }

export async function decideEditorialReview(
  store: Store, workspaceId: string, ref: EditorialReviewRef, decision: EditorialDecision,
  confirmApproval: (details: ApprovalDetails) => Promise<boolean>
): Promise<EditorialDetail | null> {
  const { draft, review } = currentReview(store.db, workspaceId, ref)
  if (review.decision !== null) throw new StudioFailure('reviewChanged')
  if (decision === 'approved') {
    const workspaceName = getWorkspace(store, workspaceId).name
    if (!await confirmApproval({ workspaceName, account: review.accountHandle, version: draft.version, planned: reviewTime(review) })) return null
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
  const { id, plannedAt, timeZone, accountHandle } = requireManualApproval(store.db, workspaceId, ref)
  return exportStudioPackage(store, prepared, directory, {
    reviewId: id, plannedAt, timeZone, account: accountHandle,
    finalize: (install) => store.db.transaction((tx) => {
      requireManualApproval(tx, workspaceId, ref)
      install()
    }, { behavior: 'immediate' })
  })
}
