import { z } from 'zod'
import { CLI_PROVIDERS, type CliProvider, type OpenRouterModel, type ProviderId } from './ai-provider'
import { codexEffort, codexModelId, type CodexModel } from './content-fields'
import { modelId } from './niche'

/**
 * Sections with their own model choice (YIN-68) and the providers each one supports, the starting provider first.
 * The only list: schemas, main and Settings all read it.
 */
export const SECTION_PROVIDERS = {
  research: ['codex', 'claude'],
  contentStudio: ['codex', 'claude', 'openrouter'],
  strategy: ['codex', 'claude', 'openrouter'],
  troubleshooting: ['codex', 'claude', 'openrouter']
} as const satisfies Record<string, readonly [ProviderId, ...ProviderId[]]>
export type AiSection = keyof typeof SECTION_PROVIDERS
export const AI_SECTIONS = Object.keys(SECTION_PROVIDERS) as AiSection[]

export function sectionSupports(section: AiSection, provider: ProviderId): boolean {
  const providers: readonly ProviderId[] = SECTION_PROVIDERS[section]
  return providers.includes(provider)
}

/** OpenRouter has no reasoning effort. */
const cliFields = { model: codexModelId, effort: codexEffort.nullable() }
const openRouterFields = { model: modelId }
/** Null means the provider's own default. */
const cli = z.strictObject(cliFields).nullable()
const openRouter = z.strictObject(openRouterFields).nullable()

const choice = z.discriminatedUnion('provider', [
  z.strictObject({ provider: z.enum(CLI_PROVIDERS), ...cliFields }),
  z.strictObject({ provider: z.literal('openrouter'), ...openRouterFields })
])
export type SavedChoice = z.output<typeof choice>

const perSection = <T>(value: (section: AiSection) => T) =>
  Object.fromEntries(AI_SECTIONS.map((section) => [section, value(section)])) as Record<AiSection, T>
/** Null means the section follows the provider default. */
const override = (section: AiSection) => choice.refine(({ provider }) => sectionSupports(section, provider)).nullable()

/** `ai-defaults.json` (YIN-67, YIN-68). Each missing or invalid key falls back on its own, so it never discards the others. */
export const aiDefaults = z.object({
  codex: cli.catch(null),
  claude: cli.catch(null),
  openRouter: openRouter.catch(null),
  sections: z.object(perSection((section) => override(section).catch(null))).catch(perSection(() => null))
})
/** Only the providers and sections present change. */
export const aiDefaultsPatch = z.strictObject({
  codex: cli, claude: cli, openRouter, sections: z.strictObject(perSection(override)).partial()
}).partial()

export type AiDefaults = z.output<typeof aiDefaults>
export type AiDefaultsPatch = z.output<typeof aiDefaultsPatch>

/** The saved default of one provider, or null for the provider's own. */
export function providerDefault(defaults: AiDefaults, provider: ProviderId): SavedChoice | null {
  if (provider === 'openrouter') return defaults.openRouter && { provider, ...defaults.openRouter }
  const saved = defaults[provider]
  return saved && { provider, ...saved }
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

/** Which part of an explicit Codex or Claude Code choice the profile's model list does not offer. Main refuses such a turn; pickers ask for another choice. */
export function codexProblem(models: readonly CodexModel[], model: string, effort?: string | null): 'model' | 'effort' | null {
  const listed = models.find(({ id }) => id === model)
  if (!listed) return 'model'
  return effort && !listed.efforts.includes(effort) ? 'effort' : null
}

export type ModelLists = { codexModels?: CodexModel[]; claudeModels?: CodexModel[]; openRouterModels?: OpenRouterModel[] }

export const cliModels = ({ codexModels, claudeModels }: ModelLists, provider: CliProvider): CodexModel[] | undefined =>
  provider === 'codex' ? codexModels : claudeModels

/** The same check for any provider. Null while that provider's list is not loaded. */
export function choiceProblem(
  { provider, model, effort }: { provider: ProviderId; model: string; effort?: string | null }, lists: ModelLists
): 'model' | 'effort' | null {
  if (provider !== 'openrouter') {
    const models = cliModels(lists, provider)
    return models ? codexProblem(models, model, effort) : null
  }
  const { openRouterModels } = lists
  return openRouterModels && !openRouterModels.some(({ id }) => id === model) ? 'model' : null
}
