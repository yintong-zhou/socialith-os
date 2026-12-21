import type { ProviderRunStatus } from '../../shared/ai-provider'

/**
 * One structured generation on any app-driven provider (ADR 0006).
 * `answer` is the raw JSON text; callers validate it. `costUsd` is the decimal cost the provider reported, or null when it reported none.
 */
export type StructuredRun = { status: ProviderRunStatus; answer: string; costUsd: string | null }

export type StructuredRunner = (prompt: string, schema: Record<string, unknown>) => Promise<StructuredRun>
