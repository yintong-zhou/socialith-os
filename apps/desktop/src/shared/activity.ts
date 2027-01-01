import type { ProviderId } from './ai-provider'

// Live progress and history of the work the operator waits for (YIN-78). Main reports typed codes; the text lives in the i18n catalogs.

export const RUN_KINDS = [
  'contentFields', 'scenes', 'weekPlan', 'ideas', 'competitors', 'brand', 'nicheBrief', 'logAdvice', 'chat', 'render', 'voice', 'image'
] as const
export type RunKind = typeof RUN_KINDS[number]

/**
 * `finished` closes the part of one source when a run asks more than one model. The run itself ends with its outcome.
 * `thinking` is all the app knows between sending the prompt and the first sign of an answer. `background`, `rendering`, `encoding`
 * and `saving` belong to renders. `speaking` is the paid voice request, which nothing can stop.
 */
export const RUN_STEPS = [
  'preparing', 'confirming', 'readingImages', 'starting', 'thinking', 'searching', 'answering',
  'speaking', 'background', 'rendering', 'encoding', 'saving', 'finished'
] as const
export type RunStep = typeof RUN_STEPS[number]

/** `refused` means the work never began: a busy slot, a declined confirmation, a missing setup. It leaves no history. */
export const RUN_OUTCOMES = ['completed', 'cancelled', 'timed_out', 'failed', 'refused'] as const
export type RunOutcome = typeof RUN_OUTCOMES[number]
export const STORED_OUTCOMES = ['completed', 'cancelled', 'timed_out', 'failed'] as const satisfies readonly RunOutcome[]

export type RunSource = { provider: ProviderId; model: string | null }

/** What a step says about itself. `query` and `url` come from the AI: untrusted text, for the screen only, never stored or logged. */
export type RunStepDetail = {
  query?: string
  url?: string
  /** Slides or frames. The only real percentage the app has. */
  done?: number
  total?: number
  /** Set when one run asks more than one model. */
  source?: RunSource
}
export type ReportStep = (step: RunStep, detail?: RunStepDetail) => void

export type RunMeta = {
  /** The id the renderer chose when it asked for the work. */
  id: string
  kind: RunKind
  /** Null for work of the local profile. */
  workspaceId: string | null
  /** Null for a render, for a voice, and for a run that asks more than one model. */
  provider: ProviderId | null
  /** Null when the provider's own default is used. */
  model: string | null
  /** Pinned skills whose rules the prompt followed (YIN-80). Null for work without a skill stage, and for runs older than the record. */
  skills?: string[] | null
}

export type RunEntry = { step: RunStep; at: number } & Pick<RunStepDetail, 'query' | 'url' | 'source'>

/** The whole state of one run. Main sends it again on every change, so a listener never has to merge events. */
export type RunActivity = RunMeta & {
  startedAt: number
  /** The last sign of life, also when no new step began. */
  updatedAt: number
  /** Oldest first. The current step is the last one. */
  entries: RunEntry[]
  progress: { done: number; total: number } | null
  /** Median `workTime` of the past completed runs of the same kind and model. Null without enough of them. */
  typicalMs: number | null
  outcome: RunOutcome | null
  endedAt: number | null
}

export type RunStepTime = { step: RunStep; ms: number }
export type RunRecord = RunMeta & {
  startedAt: number; durationMs: number; outcome: typeof STORED_OUTCOMES[number]
  /** Time on the clock per step, in order of first appearance. */
  steps: RunStepTime[]
}
export type RunOverview = { active: RunActivity[]; recent: RunRecord[] }

/** Splits the time from start to end over the steps. Steps of parallel models count for the one that began last, so the sum is the duration. */
export function stepTimes(entries: readonly RunEntry[], endedAt: number): RunStepTime[] {
  const times = new Map<RunStep, number>()
  const steps = entries.filter(({ step }) => step !== 'finished')
  steps.forEach(({ step, at }, index) => {
    const end = steps[index + 1]?.at ?? endedAt
    times.set(step, (times.get(step) ?? 0) + Math.max(0, end - at))
  })
  return [...times].map(([step, ms]) => ({ step, ms }))
}

/** The time without the wait for the operator's own confirmation. Estimates use it, so compare them with it. */
export const workTime = (steps: readonly RunStepTime[]): number => steps.reduce((sum, { step, ms }) => step === 'confirming' ? sum : sum + ms, 0)
