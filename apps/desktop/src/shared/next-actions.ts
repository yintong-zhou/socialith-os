import type { EditorialEntry } from './editorial'
import { SNAPSHOT_WINDOWS, snapshotRange, type Publication, type SnapshotWindow } from './publications'

/** What needs the operator now. One item per kind: how many there are, and the most urgent one. */
export type NextAction =
  /** `at` is when an open window closes, or when the next one opens. */
  | { kind: 'metrics'; count: number; caption: string; at: number; window: SnapshotWindow; open: boolean }
  | { kind: 'posts'; count: number; caption: string; at: number; overdue: boolean }
  | { kind: 'reviews'; count: number; caption: string; at: number | null; draftId: string }

/** `endOfDay` is the first moment of the next local day. The caller computes it, so its `Date` handles daylight saving time. */
export function nextActions(entries: EditorialEntry[], publications: Publication[], now: number, endOfDay: number): NextAction[] {
  // A window saved as missed has a snapshot too, so it does not come back.
  const unread = publications.flatMap(({ caption, publishedAt, snapshots }) => SNAPSHOT_WINDOWS
    .filter((window) => snapshots[window].length === 0)
    .map((window) => ({ caption, window, ...snapshotRange(window, publishedAt) })))
  const open = unread.filter(({ from, to }) => from <= now && now <= to).sort((a, b) => a.to - b.to)
  const later = unread.filter(({ from }) => from > now && from < endOfDay).sort((a, b) => a.from - b.from)

  // Without a planned time an entry sorts last and is never due.
  const plannedAt = ({ review }: EditorialEntry): number => review?.planned?.at ?? Number.MAX_SAFE_INTEGER
  const byPlan = (status: EditorialEntry['status']) => entries.filter((entry) => entry.status === status).sort((a, b) => plannedAt(a) - plannedAt(b))
  const posts = byPlan('approved').filter((entry) => plannedAt(entry) < endOfDay)
  const reviews = byPlan('inReview')

  const [closing] = open
  const [opening] = later
  const [post] = posts
  const [review] = reviews
  const actions: NextAction[] = []
  // Open readings go first: the first window lasts 4 hours, and a missed one cannot be recovered.
  if (closing) actions.push({ kind: 'metrics', count: open.length, caption: closing.caption, at: closing.to, window: closing.window, open: true })
  if (post) actions.push({ kind: 'posts', count: posts.length, caption: post.caption, at: plannedAt(post), overdue: plannedAt(post) < now })
  if (review) {
    actions.push({ kind: 'reviews', count: reviews.length, caption: review.caption, at: review.review?.planned?.at ?? null, draftId: review.draftId })
  }
  if (!closing && opening) {
    actions.push({ kind: 'metrics', count: later.length, caption: opening.caption, at: opening.from, window: opening.window, open: false })
  }
  return actions
}
