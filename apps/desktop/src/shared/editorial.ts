import { z } from 'zod'
import { studioId, type StudioAsset, type StudioVersion } from './studio'

export const editorialDraftRef = z.strictObject({ draftId: studioId, versionId: studioId })
export const editorialReviewRef = editorialDraftRef.extend({ reviewId: studioId })
export const editorialPlan = z.strictObject({
  local: z.string().regex(/^[1-9]\d{3}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  timeZone: z.string().trim().min(1).max(64)
}).nullable()
export const editorialDecision = z.enum(['approved', 'changesRequested'])

export type EditorialDraftRef = z.infer<typeof editorialDraftRef>
export type EditorialReviewRef = z.infer<typeof editorialReviewRef>
export type EditorialPlan = z.infer<typeof editorialPlan>
export type EditorialDecision = z.infer<typeof editorialDecision>
export type PlannedTime = { at: number; timeZone: string }
export type EditorialStatus = 'draft' | 'inReview' | 'approved' | 'published'
/** What the operator sees. Requested changes leave the post a draft: only the label differs, until a new version answers them. */
export const POST_STATES = ['draft', 'changesRequested', 'inReview', 'approved', 'published'] as const satisfies readonly (EditorialStatus | 'changesRequested')[]
export type PostState = typeof POST_STATES[number]
export type EditorialReview = {
  id: string
  versionId: string
  revision: number
  submittedAt: number
  decision: EditorialDecision | null
  decidedAt: number | null
  planned: PlannedTime | null
  /** The target account, with the username it had. `current` is false once it was renamed or removed: the approval no longer holds. */
  account: { id: string; handle: string; current: boolean } | null
}
export type EditorialEntry = {
  draftId: string
  versionId: string
  revision: number
  caption: string
  status: EditorialStatus
  review: EditorialReview | null
  /** Where the calendar shows the post: when it really went out, or the last time sent to review, which a new version keeps. */
  time: PlannedTime | null
  /** The newest publication of an earlier version. An edited post is a draft again, but it is still live. */
  publishedBefore: (PlannedTime & { revision: number }) | null
}
export type EditorialDetail = {
  entry: EditorialEntry
  version: StudioVersion
  assets: StudioAsset[]
  history: EditorialReview[]
  /** The time of the plan slot this draft fills: a suggestion for the review, never an approval. */
  slotTime: PlannedTime | null
}

export const postState = ({ status, review }: Pick<EditorialEntry, 'status' | 'review'>): PostState =>
  status === 'draft' && review?.decision === 'changesRequested' ? 'changesRequested' : status

/** Approved, and its time has passed without a recorded publication. */
export const isOverdue = ({ status, time }: Pick<EditorialEntry, 'status' | 'time'>, now: number): boolean =>
  status === 'approved' && time !== null && time.at < now

export function wallTimeFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone, calendar: 'iso8601', numberingSystem: 'latn', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  })
}

export function wallTime(formatter: Intl.DateTimeFormat, at: number): string {
  const parts = Object.fromEntries(formatter.formatToParts(at).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`
}
