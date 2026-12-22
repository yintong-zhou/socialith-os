import { z } from 'zod'
import { MAX_SELECTED_LOGS } from './logs'
import { providerChoice, text, type NicheRunStatus } from './niche'

/** AI troubleshooting advice on selected log entries (YIN-66). The renderer names entries by id and never sends their text. */
export const logAdviceRequest = z.strictObject({
  ids: z.array(z.uuid()).min(1).max(MAX_SELECTED_LOGS).refine((ids) => new Set(ids).size === ids.length),
  choice: providerChoice
})
export type LogAdviceRequest = z.infer<typeof logAdviceRequest>

/** Higher than the lengths the prompt asks for, so a slightly long answer the user has paid for is still readable. */
const item = text(500)
export const logAdvice = z.strictObject({
  summary: text(1_000),
  causes: z.array(z.strictObject({ cause: item, confidence: z.enum(['low', 'medium', 'high']) })).min(1).max(5),
  steps: z.array(item).min(1).max(8),
  missing: z.array(item).max(5)
})
export type LogAdvice = z.infer<typeof logAdvice>

/** `text` is the whole prompt. `token` proves main built it for this provider and model. `missing` counts selected entries no longer in the log. */
export type LogAdvicePreview = { text: string; token: string; missing: number }
type LogsGone = 'logs_unavailable' | 'logs_unreadable'
export type LogAdvicePreviewResult = { status: 'ready'; preview: LogAdvicePreview } | { status: LogsGone }
export type LogAdviceResult =
  | { status: 'completed'; advice: LogAdvice; costUsd: string | null }
  /** Nothing was sent: the text is no longer the one shown. */
  | { status: 'preview_changed'; preview: LogAdvicePreview }
  | { status: LogsGone | 'workspace_missing' }
  | { status: Exclude<NicheRunStatus, 'completed'>; costUsd: string | null }
