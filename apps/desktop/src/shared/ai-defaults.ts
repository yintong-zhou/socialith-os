import { z } from 'zod'
import { codexEffort, codexModelId, type CodexModel } from './content-fields'
import { modelId } from './niche'

/** Null means the provider's own default. OpenRouter has no reasoning effort. */
const codex = z.strictObject({ model: codexModelId, effort: codexEffort.nullable() }).nullable()
const openRouter = z.strictObject({ model: modelId }).nullable()

/** `ai-defaults.json` (YIN-67). Each missing or invalid key falls back on its own, so it never discards the others. */
export const aiDefaults = z.object({ codex: codex.catch(null), openRouter: openRouter.catch(null) })
/** Only the providers present change. */
export const aiDefaultsPatch = z.strictObject({ codex, openRouter }).partial()

export type AiDefaults = z.output<typeof aiDefaults>
export type AiDefaultsPatch = z.output<typeof aiDefaultsPatch>

/** Which part of an explicit Codex choice the profile's model list does not offer. Main refuses such a turn; pickers ask for another choice. */
export function codexProblem(models: readonly CodexModel[], model: string, effort?: string | null): 'model' | 'effort' | null {
  const listed = models.find(({ id }) => id === model)
  if (!listed) return 'model'
  return effort && !listed.efforts.includes(effort) ? 'effort' : null
}
