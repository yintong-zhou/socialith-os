import { z } from 'zod'
import type { OpenRouterModel, OpenRouterModelsResult, ProviderRunStatus } from '../../shared/ai-provider'
import type { ReportStep } from '../../shared/activity'
import { logProviderOutcome } from '../services/app-log'
import type { StructuredRun, StructuredRunner } from './structured-runner'

const API = 'https://openrouter.ai/api/v1'
const CHAT_PATH = '/api/v1/chat/completions'
const MAX_MODELS = 1000
/** Output cap per paid request, reasoning included: bounds what one runaway or injected answer can cost (ADR 0006). */
export const MAX_OUTPUT_TOKENS = 8192
/** Includes `~vendor/name-latest` aliases. */
const MODEL_ID = /^~?[\w.-]+\/[\w.:-]+$/
const SCHEMA_NAME = /^[\w-]{1,64}$/
const PRICE = /^\d+(\.\d+)?$/

type Fetch = typeof globalThis.fetch
type Failure = { status: Exclude<ProviderRunStatus, 'completed'> }

/** `:online` turns on OpenRouter's paid web search plugin, which ADR 0006 excludes. */
export function isAllowedModel(model: string): boolean {
  return model.length <= 100 && MODEL_ID.test(model) && !model.endsWith(':online')
}

function statusFor(code: number): Failure['status'] {
  if (code === 401) return 'authentication_required'
  if (code === 402) return 'insufficient_credits'
  if (code === 408) return 'timed_out'
  if (code === 429) return 'rate_limited'
  // 403 also covers guardrail and moderation blocks, so it is not treated as a key problem.
  return 'provider_error'
}

/**
 * Runs one request under the caller's signal and a timeout. Never throws; errors are reduced to a status
 * so no header, key or response body can reach a log or the renderer.
 */
async function call<T extends { status: ProviderRunStatus }>(
  fetchFn: Fetch, url: string, init: RequestInit, signal: AbortSignal | undefined, timeoutMs: number,
  read: (response: Response) => Promise<T | Failure>
): Promise<T | Failure> {
  if (signal?.aborted) return { status: 'cancelled' }
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs)
  const cancel = () => controller.abort()
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const response = await fetchFn(url, { ...init, signal: controller.signal })
    if (!response.ok) {
      void response.body?.cancel().catch(() => {})
      return { status: statusFor(response.status) }
    }
    return await read(response)
  } catch {
    return { status: timedOut ? 'timed_out' : signal?.aborted ? 'cancelled' : 'provider_error' }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

const modelRow = z.object({
  id: z.string().refine(isAllowedModel),
  name: z.string().trim().min(1).max(200),
  context_length: z.number().int().positive().nullish(),
  // Router models report -1 (variable price); a paid-run confirmation cannot show them honestly.
  pricing: z.object({ prompt: z.string().regex(PRICE), completion: z.string().regex(PRICE) }),
  supported_parameters: z.array(z.string()),
  endpoints: z.array(z.string()).optional()
})

/** Public model list, filtered to chat models with JSON-schema structured output. No key is sent. */
export async function listOpenRouterModels({ fetch: fetchFn = fetch, signal, timeoutMs = 30_000 }: {
  fetch?: Fetch; signal?: AbortSignal; timeoutMs?: number
} = {}): Promise<OpenRouterModelsResult> {
  const result = await call(fetchFn, API + '/models', { method: 'GET' }, signal, timeoutMs, async (response): Promise<OpenRouterModelsResult> => {
    const body = z.object({ data: z.array(z.unknown()) }).safeParse(await response.json())
    if (!body.success) return { status: 'provider_error' }
    const models: OpenRouterModel[] = []
    for (const item of body.data.data) {
      const row = modelRow.safeParse(item)
      if (!row.success) continue
      const { id, name, context_length, pricing, supported_parameters, endpoints } = row.data
      if (!supported_parameters.includes('structured_outputs')) continue
      if (endpoints && !endpoints.includes(CHAT_PATH)) continue
      models.push({ id, name, promptPrice: pricing.prompt, completionPrice: pricing.completion, contextLength: context_length ?? null })
    }
    models.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    return { status: 'completed', models: models.slice(0, MAX_MODELS) }
  })
  logProviderOutcome('openrouter', result.status, 'provider_models_failed')
  return result
}

const completion = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }) })).optional(),
  // A malformed usage block must not discard an answer the user has already paid for.
  usage: z.object({ cost: z.unknown() }).nullish().catch(null),
  error: z.object({ code: z.number().optional() }).nullish()
})

/** Plain decimal, never exponent notation (`String(1e-7)` is "1e-7"). */
function decimal(cost: unknown): string | null {
  if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) return null
  return cost.toFixed(12).replace(/\.?0+$/, '')
}

export type OpenRouterRunOptions = {
  /** Read from the secret store in main immediately before the call. */
  key: string | null
  model: string
  prompt: string
  schema: Record<string, unknown>
  schemaName?: string
  fetch?: Fetch
  signal?: AbortSignal
  timeoutMs?: number
  onStep?: ReportStep
}

/** One paid structured generation. The caller has already obtained native confirmation (ADR 0006). */
export async function runOpenRouterStructured({
  key, model, prompt, schema, schemaName = 'result', fetch: fetchFn = fetch, signal, timeoutMs = 300_000, onStep
}: OpenRouterRunOptions): Promise<StructuredRun> {
  if (signal?.aborted) return fail('cancelled')
  if (!key) return fail('not_configured')
  if (!isAllowedModel(model) || !SCHEMA_NAME.test(schemaName) || !prompt.trim()) return fail('configuration_rejected')
  const init: RequestInit = {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    // Never forward the bearer to another host.
    redirect: 'error',
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_schema', json_schema: { name: schemaName, strict: true, schema } },
      // Route only to endpoints that honor response_format; others would bill for non-JSON output.
      provider: { require_parameters: true },
      max_tokens: MAX_OUTPUT_TOKENS,
      stream: false
    })
  }
  try { onStep?.('thinking') } catch { /* Progress must never fail a paid request. */ }
  const result = await call(fetchFn, API + '/chat/completions', init, signal, timeoutMs, async (response): Promise<StructuredRun> => {
    const body = completion.safeParse(await response.json())
    if (!body.success) return fail('provider_error')
    // A 200 can still carry a generation error and no choices.
    if (body.data.error) return fail(statusFor(body.data.error.code ?? 500))
    const answer = body.data.choices?.[0]?.message.content
    if (!answer) return fail('provider_error')
    return { status: 'completed', answer, costUsd: decimal(body.data.usage?.cost) }
  })
  return 'answer' in result ? result : fail(result.status)
}

function fail(status: Failure['status']): StructuredRun {
  return { status, answer: '', costUsd: null }
}

export function openRouterRunner(options: Omit<OpenRouterRunOptions, 'prompt' | 'schema'>): StructuredRunner {
  return async (prompt, schema) => {
    const run = await runOpenRouterStructured({ ...options, prompt, schema })
    logProviderOutcome('openrouter', run.status)
    return run
  }
}
