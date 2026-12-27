import type { AgentTurnStatus } from './agent'

/** Local CLIs the app runs on the operator's own subscription: Codex (ADR 0003) and Claude Code (ADR 0007). */
export const CLI_PROVIDERS = ['codex', 'claude'] as const
export type CliProvider = typeof CLI_PROVIDERS[number]
/** Providers the app drives itself. OpenRouter is the only metered one (ADR 0006). */
export type ProviderId = CliProvider | 'openrouter'

/** One structured run on any provider. OpenRouter adds metered-API outcomes to the CLI statuses. */
export type ProviderRunStatus = AgentTurnStatus | 'insufficient_credits' | 'provider_error'

/** The operator's explicit choice. There is never an automatic switch between providers. */
export type ProviderChoice =
  | { provider: CliProvider; model: string; effort?: string }
  | { provider: 'openrouter'; model: string }

/** What OpenRouter reported for a run: null when it reported no cost, also if the run stopped right before sending. Absent when no paid run was confirmed. */
export type RunCost = { costUsd?: string | null }

/** OpenRouter model that supports JSON-schema structured output. Prices are USD per token as decimal strings, as OpenRouter reports them. */
export type OpenRouterModel = {
  id: string
  name: string
  promptPrice: string | null
  completionPrice: string | null
  contextLength: number | null
}

/** Whether main holds a key, never the key itself. */
export type ApiKeyStatus = { configured: boolean; encryptionAvailable: boolean }
export type SecretSaveResult = 'saved' | 'invalid' | 'encryption_unavailable'

export type OpenRouterModelsResult =
  | { status: 'completed'; models: OpenRouterModel[] }
  | { status: Exclude<ProviderRunStatus, 'completed'> }

/** USD per token as reported, shown per 1M tokens without float noise. Used by the consent dialog and the model picker. */
export function perMillion(price: string | null): string | null {
  if (price === null) return null
  const value = Number(price) * 1e6
  return Number.isFinite(value) ? String(Number(value.toPrecision(12))) : null
}
