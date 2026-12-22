import { z } from 'zod'
import type { OpenRouterModel, ProviderId } from './ai-provider'
import { codexEffort, codexModelId, type CodexModel } from './content-fields'
import { modelId } from './niche'

/**
 * Sections with their own model choice (YIN-68) and the providers each one supports, the starting provider first.
 * The only list: schemas, main and Settings all read it. Claude Code is never driven by the app (ADR 0005).
 */
export const SECTION_PROVIDERS = {
  research: ['codex'],
  contentStudio: ['codex'],
  strategy: ['codex', 'openrouter'],
  troubleshooting: ['codex', 'openrouter']
} as const satisfies Record<string, readonly [ProviderId, ...ProviderId[]]>
export type AiSection = keyof typeof SECTION_PROVIDERS
export const AI_SECTIONS = Object.keys(SECTION_PROVIDERS) as AiSection[]

export function sectionSupports(section: AiSection, provider: ProviderId): boolean {
  const providers: readonly ProviderId[] = SECTION_PROVIDERS[section]
  return providers.includes(provider)
}

/** OpenRouter has no reasoning effort. */
const codexFields = { model: codexModelId, effort: codexEffort.nullable() }
const openRouterFields = { model: modelId }
/** Null means the provider's own default. */
const codex = z.strictObject(codexFields).nullable()
const openRouter = z.strictObject(openRouterFields).nullable()

const choice = z.discriminatedUnion('provider', [
  z.strictObject({ provider: z.literal('codex'), ...codexFields }),
  z.strictObject({ provider: z.literal('openrouter'), ...openRouterFields })
])
export type SavedChoice = z.output<typeof choice>

const perSection = <T>(value: (section: AiSection) => T) =>
  Object.fromEntries(AI_SECTIONS.map((section) => [section, value(section)])) as Record<AiSection, T>
/** Null means the section follows the provider default. */
const override = (section: AiSection) => choice.refine(({ provider }) => sectionSupports(section, provider)).nullable()

/** `ai-defaults.json` (YIN-67, YIN-68). Each missing or invalid key falls back on its own, so it never discards the others. */
export const aiDefaults = z.object({
  codex: codex.catch(null),
  openRouter: openRouter.catch(null),
  sections: z.object(perSection((section) => override(section).catch(null))).catch(perSection(() => null))
})
/** Only the providers and sections present change. */
export const aiDefaultsPatch = z.strictObject({
  codex, openRouter, sections: z.strictObject(perSection(override)).partial()
}).partial()

export type AiDefaults = z.output<typeof aiDefaults>
export type AiDefaultsPatch = z.output<typeof aiDefaultsPatch>

/** The saved default of one provider, or null for the provider's own. */
export function providerDefault(defaults: AiDefaults, provider: ProviderId): SavedChoice | null {
  if (provider === 'codex') return defaults.codex && { provider, ...defaults.codex }
  return defaults.openRouter && { provider, ...defaults.openRouter }
}

/**
 * What a section uses: its override, else the default of its starting provider. Asking for one provider ignores an
 * override on another, so a choice never crosses providers.
 */
export function sectionChoice(defaults: AiDefaults, section: AiSection, provider?: ProviderId): SavedChoice | null {
  const saved = defaults.sections[section]
  if (saved && (!provider || saved.provider === provider)) return saved
  return providerDefault(defaults, provider ?? SECTION_PROVIDERS[section][0])
}

/** Which part of an explicit Codex choice the profile's model list does not offer. Main refuses such a turn; pickers ask for another choice. */
export function codexProblem(models: readonly CodexModel[], model: string, effort?: string | null): 'model' | 'effort' | null {
  const listed = models.find(({ id }) => id === model)
  if (!listed) return 'model'
  return effort && !listed.efforts.includes(effort) ? 'effort' : null
}

export type ModelLists = { codexModels?: CodexModel[]; openRouterModels?: OpenRouterModel[] }

/** The same check for either provider. Null while that provider's list is not loaded. */
export function choiceProblem(
  { provider, model, effort }: { provider: ProviderId; model: string; effort?: string | null }, { codexModels, openRouterModels }: ModelLists
): 'model' | 'effort' | null {
  if (provider === 'codex') return codexModels ? codexProblem(codexModels, model, effort) : null
  return openRouterModels && !openRouterModels.some(({ id }) => id === model) ? 'model' : null
}
