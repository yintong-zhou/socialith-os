import type { ProviderId, ProviderRunStatus, RunCost } from '../../shared/ai-provider'
import { logProviderOutcome } from '../services/app-log'
import type { TurnOptions } from './sessions'

/**
 * One structured generation on any app-driven provider (ADR 0006).
 * `answer` is the raw JSON text; callers validate it. `costUsd` is the decimal cost the provider reported, or null when it reported none.
 */
export type StructuredRun = { status: ProviderRunStatus; answer: string; costUsd: string | null }

/** `images` are for the CLIs only: provider-runs refuses them on OpenRouter. */
export type StructuredRunner = (prompt: string, schema: Record<string, unknown>, images?: TurnOptions['images']) => Promise<StructuredRun>

/** One generation, prepared before anyone is asked to pay for it. `read` returns the fields of the result, or null for an unusable answer. */
export type StructuredJob<T extends object> = {
  prompt: string; schema: Record<string, unknown>; images?: TurnOptions['images']; read: (answer: string) => T | null
}

/** Runs a job and checks its answer. Only a run on OpenRouter has a cost, also when its answer is unusable: it may have been charged. */
export async function runJob<T extends object>(
  runner: StructuredRunner, provider: ProviderId, { prompt, schema, images, read }: StructuredJob<T>
): Promise<({ status: 'completed' } & T | { status: Exclude<ProviderRunStatus, 'completed'> | 'invalid_result' }) & RunCost> {
  const { status, answer, costUsd } = await runner(prompt, schema, images)
  const cost: RunCost = provider === 'openrouter' ? { costUsd } : {}
  if (status !== 'completed') return { status, ...cost }
  const value = read(answer)
  if (value) return { status, ...value, ...cost }
  logProviderOutcome(provider, 'invalid_result')
  return { status: 'invalid_result', ...cost }
}
