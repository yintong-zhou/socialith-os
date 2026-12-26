import {
  stepTimes, workTime, type RunActivity, type RunEntry, type RunKind, type RunSource, type RunStep
} from '../../../../shared/activity'
import type { ProviderId } from '../../../../shared/ai-provider'
import type { Messages } from '../../i18n/en'

/** What the page knows, in the order of the last change. Ended runs stay for the panels that show their outcome. */
export type Runs = readonly RunActivity[]

const KEPT_ENDED = 20
const QUIET_MS = 60_000

/** One update from main. They arrive in order, so on a tie the update is the newer one. The end is final. */
export function mergeUpdate(runs: Runs, run: RunActivity): Runs {
  const known = runs.find(({ id }) => id === run.id)
  if (known && (known.outcome || (!run.outcome && run.updatedAt < known.updatedAt))) return runs
  const next = [...runs.filter((one) => one !== known), run]
  const forgotten = next.filter(({ outcome }) => outcome).slice(0, -KEPT_ENDED)
  return next.filter((one) => !forgotten.includes(one))
}

/**
 * The answer to a list request, which can be older than the updates received meanwhile. A run that began before the request and is
 * not in the answer has ended without telling: main sends no updates while the app is locked.
 */
export function mergeList(runs: Runs, active: Runs, requestedAt: number): Runs {
  const listed = new Set(active.map(({ id }) => id))
  const kept = runs.filter(({ id, outcome, startedAt }) => outcome || listed.has(id) || startedAt >= requestedAt)
  const news = active.filter((run) => !kept.some(({ id, updatedAt }) => id === run.id && updatedAt >= run.updatedAt))
  return news.reduce(mergeUpdate, kept)
}

/** What runs now, the oldest first. */
export const activeRuns = (runs: Runs): RunActivity[] => runs.filter(({ outcome }) => !outcome).sort((a, b) => a.startedAt - b.startedAt)

const sameSource = (a: RunSource | undefined, b: RunSource | undefined): boolean => a?.provider === b?.provider && a?.model === b?.model

/** Models work in parallel, so a step ends with the next one of the same model. A step of the whole run ends with any next one. */
const endOf = (entries: readonly RunEntry[], index: number): number | undefined => {
  const source = entries[index]?.source
  return entries.slice(index + 1).find((later) => !source || sameSource(source, later.source))?.at
}

const ongoing = (entries: readonly RunEntry[]): RunEntry[] =>
  entries.filter(({ step }, index) => step !== 'finished' && endOf(entries, index) === undefined)

/** The latest step still in progress. Between the end of the last model and the end of the run, the last step that was. */
export const currentStep = (entries: readonly RunEntry[]): RunStep =>
  (ongoing(entries).at(-1) ?? entries.findLast(({ step }) => step !== 'finished'))?.step ?? 'preparing'

/** The work that keeps a provider busy, as far as the app follows it. */
export function busyKind(runs: Runs, provider: ProviderId): RunKind | undefined {
  return activeRuns(runs).find((run) =>
    run.provider === provider || ongoing(run.entries).some(({ source }) => source?.provider === provider))?.kind
}

export type StepRow = { step: RunStep; ms: number; found: { kind: 'query' | 'opened'; text: string }[] }
export type StepGroup = { source: RunSource | undefined; finished: boolean; rows: StepRow[] }

/** Host name of a page the AI opened. The rest of the address is its own text, and stays out. */
export const hostOf = (url: string): string | undefined => URL.canParse(url) ? new URL(url).hostname || undefined : undefined

/** The steps for the screen: one group per model, one row per step with what it searched and opened. */
export function stepGroups(entries: readonly RunEntry[], now: number): StepGroup[] {
  const groups: StepGroup[] = []
  entries.forEach((entry, index) => {
    let group = groups.find(({ source }) => sameSource(source, entry.source))
    if (!group) groups.push(group = { source: entry.source, finished: false, rows: [] })
    group.finished = entry.step === 'finished'
    if (group.finished) return
    let row = group.rows.at(-1)
    if (row?.step !== entry.step) group.rows.push(row = { step: entry.step, ms: 0, found: [] })
    row.ms += Math.max(0, (endOf(entries, index) ?? now) - entry.at)
    if (entry.query) row.found.push({ kind: 'query', text: entry.query })
    const host = entry.url && hostOf(entry.url)
    if (host) row.found.push({ kind: 'opened', text: host })
  })
  return groups
}

/** Which estimate line to show. The wait for the operator does not count, because the estimate leaves it out too. */
export function estimateLine({ kind, provider, typicalMs, entries }: RunActivity, now: number): 'typical' | 'overTypical' | 'noTypical' | undefined {
  if (typicalMs !== null) return workTime(stepTimes(entries, now)) > typicalMs ? 'overTypical' : 'typical'
  return provider && kind !== 'render' ? 'noTypical' : undefined
}

/** Whole minutes without a sign of life, in ms. Zero while the app itself waits for the operator, and for a voice, which cannot be cancelled. */
export const quietFor = ({ entries, updatedAt }: RunActivity, now: number): number =>
  now - updatedAt > QUIET_MS && !['confirming', 'speaking'].includes(currentStep(entries)) ? Math.floor((now - updatedAt) / 60_000) * 60_000 : 0

export function formatDuration(ms: number, language: string): string {
  const unit = (value: number, name: 'minute' | 'second') =>
    new Intl.NumberFormat(language, { style: 'unit', unit: name, unitDisplay: 'narrow' }).format(value)
  const total = Math.floor(ms / 1000)
  if (total < 1) return `<${unit(1, 'second')}`
  const [minutes, seconds] = [Math.floor(total / 60), total % 60]
  return [minutes && unit(minutes, 'minute'), seconds && unit(seconds, 'second')].filter(Boolean).join(' ')
}

/** With its billing path, like every other place that names a model. */
export const sourceLabel = (m: Messages, { provider, model }: RunSource): string =>
  [m.strategy.ai.providers[provider], model].filter(Boolean).join(' · ')
