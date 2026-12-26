import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm'
import type {
  ReportStep, RunActivity, RunEntry, RunMeta, RunOutcome, RunOverview, RunRecord, RunSource, RunStepDetail
} from '../../shared/activity'
import { stepTimes, STORED_OUTCOMES, workTime } from '../../shared/activity'
import { runHistory } from '../storage/schema'
import type { Store } from '../storage/store'
import { errorDetails, logEvent } from './app-log'

/** Below this the median says more about luck than about the next run. */
const MIN_TYPICAL_RUNS = 3
const TYPICAL_RUNS = 10
const RECENT_RUNS = 20
/** Newest rows kept. The history explains recent waits: it is not an archive. */
const KEPT_RUNS = 500
/** A long search can open many pages. The start of the run and the latest steps are kept. */
const MAX_ENTRIES = 60
const MAX_DETAIL_LENGTH = 300

/** Repeated steps are signs of life: the page needs them to tell a slow answer from a stuck one, but not each of them. */
const ALIVE_INTERVAL_MS = 1000

type Running = { activity: RunActivity; controller: AbortController; sentAt: number }
/** `cancelled` tells work that stopped early from work that ended by itself, when the result alone cannot. */
type TrackOptions<T> = { outcome: (result: T, cancelled: boolean) => RunOutcome }

/** One line of plain text from the AI, without control or format characters such as bidi overrides. */
const plain = (text: string | undefined): string | undefined =>
  text?.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, MAX_DETAIL_LENGTH) || undefined

const sameSource = (a: RunSource | undefined, b: RunSource | undefined): boolean => a?.provider === b?.provider && a?.model === b?.model

function readEntry(step: RunEntry['step'], at: number, { query, url, source }: RunStepDetail): RunEntry {
  const [safeQuery, safeUrl] = [plain(query), plain(url)]
  return { step, at, ...(safeQuery && { query: safeQuery }), ...(safeUrl && { url: safeUrl }), ...(source && { source }) }
}

/** The outcome of a call that answers with a provider status, for `track`. */
export function statusOutcome(status: string): RunOutcome {
  switch (status) {
    case 'completed': case 'no_results': return 'completed'
    case 'cancelled': case 'timed_out': return status
    case 'busy': case 'declined': case 'not_configured': case 'authentication_required': case 'model_unavailable':
    case 'configuration_rejected': case 'unavailable': case 'image_too_large': case 'too_long':
    case 'no_brief': case 'no_go': case 'workspace_missing': case 'preview_changed': case 'logs_unavailable': case 'logs_unreadable':
      return 'refused'
    default: return 'failed'
  }
}

/**
 * Follows the work the operator waits for: publishes every change, cancels it on request and keeps a short history without
 * prompts, answers, queries or addresses. A problem here never fails the work itself.
 */
export function createRunTracker({ store, publish }: { store: Store; publish: (activity: RunActivity) => void }) {
  const running = new Map<string, Running>()

  function guarded<T>(fallback: T, work: () => T): T {
    try {
      return work()
    } catch (error) {
      logEvent({ level: 'warning', source: 'app', event: 'run_history_failed', ...errorDetails(error) })
      return fallback
    }
  }

  function typicalDuration({ kind, provider, model }: RunMeta): number | null {
    // Without one model there is nothing to compare: a panel or a render depends on how much was asked.
    if (!provider) return null
    const rows = store.db.select({ steps: runHistory.steps }).from(runHistory).where(and(
      eq(runHistory.kind, kind), eq(runHistory.provider, provider), model ? eq(runHistory.model, model) : isNull(runHistory.model),
      eq(runHistory.outcome, 'completed')
    )).orderBy(desc(runHistory.startedAt)).limit(TYPICAL_RUNS).all().map(({ steps }) => workTime(steps)).sort((a, b) => a - b)
    if (rows.length < MIN_TYPICAL_RUNS) return null
    const middle = Math.floor(rows.length / 2)
    return rows.length % 2 ? rows[middle]! : Math.round((rows[middle - 1]! + rows[middle]!) / 2)
  }

  function save({ id, kind, workspaceId, provider, model, startedAt, entries }: RunActivity, outcome: RunOutcome, endedAt: number): void {
    const stored = STORED_OUTCOMES.find((value) => value === outcome)
    if (!stored) return
    guarded(undefined, () => {
      store.db.insert(runHistory).values({
        id, kind, workspaceId, provider, model, startedAt, durationMs: endedAt - startedAt, outcome: stored, steps: stepTimes(entries, endedAt)
      }).onConflictDoNothing().run()
      const old = store.db.select({ id: runHistory.id }).from(runHistory).orderBy(desc(runHistory.startedAt)).limit(-1).offset(KEPT_RUNS)
      store.db.delete(runHistory).where(inArray(runHistory.id, old)).run()
    })
  }

  function send(run: Running): void {
    run.sentAt = Date.now()
    guarded(undefined, () => publish(structuredClone(run.activity)))
  }

  function report(run: Running, step: RunEntry['step'], detail: RunStepDetail): void {
    const { activity } = run
    if (activity.outcome) return
    const { entries } = activity
    const now = Date.now()
    activity.updatedAt = now
    const entry = readEntry(step, now, detail)
    const last = entries.findLast(({ source }) => sameSource(source, entry.source))
    const begins = last?.step !== step || Boolean(entry.query || entry.url)
    if (begins) {
      entries.push(entry)
      // The latest entry of each source is its current step: keep it.
      if (entries.length > MAX_ENTRIES) entries.splice(entries.findIndex((old, index) =>
        index >= MAX_ENTRIES / 2 && entries.slice(index + 1).some((later) => sameSource(later.source, old.source))), 1)
    }
    const before = activity.progress && Math.floor(activity.progress.done / activity.progress.total * 100)
    activity.progress = detail.total ? { done: Math.min(detail.done ?? 0, detail.total), total: detail.total } : begins ? null : activity.progress
    const percent = activity.progress && Math.floor(activity.progress.done / activity.progress.total * 100)
    // A Reel has almost two hundred frames, and an answer arrives in many pieces.
    if (begins || percent !== before || now - run.sentAt >= ALIVE_INTERVAL_MS) send(run)
  }

  return {
    /**
     * Runs `work` under the renderer's id. `signal` aborts when the operator cancels; the work decides how to stop and
     * still returns its own result.
     */
    async track<T>(meta: RunMeta, work: (report: ReportStep, signal: AbortSignal) => Promise<T>, { outcome }: TrackOptions<T>): Promise<T> {
      if (running.has(meta.id)) throw new Error('Duplicate request')
      const startedAt = Date.now()
      const run: Running = {
        controller: new AbortController(), sentAt: 0,
        activity: {
          ...meta, startedAt, updatedAt: startedAt, entries: [{ step: 'preparing', at: startedAt }], progress: null,
          typicalMs: guarded(null, () => typicalDuration(meta)), outcome: null, endedAt: null
        }
      }
      running.set(meta.id, run)
      send(run)
      let ended: RunOutcome = 'failed'
      try {
        const result = await work((step, detail = {}) => report(run, step, detail), run.controller.signal)
        ended = outcome(result, run.controller.signal.aborted)
        // One of several models can be busy, and a CLI can refuse its setup late. Once a model was asked, the work did begin.
        if (ended === 'refused' && run.activity.entries.some(({ step }) => step === 'thinking')) ended = 'failed'
        return result
      } finally {
        running.delete(meta.id)
        // Work that stops by throwing has no result to read the outcome from.
        if (ended === 'failed' && run.controller.signal.aborted) ended = 'cancelled'
        const endedAt = Date.now()
        Object.assign(run.activity, { outcome: ended, endedAt, updatedAt: endedAt })
        save(run.activity, ended, endedAt)
        send(run)
      }
    },
    cancel(id: string): void {
      running.get(id)?.controller.abort()
    },
    /** Everything that runs, and the recent history of one workspace with the work of the local profile. */
    list(workspaceId: string | null): RunOverview {
      const own = isNull(runHistory.workspaceId)
      const recent: RunRecord[] = store.db.select().from(runHistory)
        .where(workspaceId ? or(eq(runHistory.workspaceId, workspaceId), own) : own)
        .orderBy(desc(runHistory.startedAt)).limit(RECENT_RUNS).all()
      return { active: [...running.values()].map(({ activity }) => structuredClone(activity)), recent }
    }
  }
}

export type RunTracker = ReturnType<typeof createRunTracker>
