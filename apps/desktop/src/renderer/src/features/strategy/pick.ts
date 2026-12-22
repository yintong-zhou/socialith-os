import {
  choiceProblem, cliModels, providerDefault, sectionChoice, type AiDefaults, type ModelLists, type SavedChoice
} from '../../../../shared/ai-defaults'
import type { ProviderChoice, ProviderId } from '../../../../shared/ai-provider'

/** Model '' means not picked yet (see resolvePick); effort '' means the model's default. */
export type Pick = { provider: ProviderId; model: string; effort: string }

/** The loaded lists and what the operator saved for a provider. */
export type Sources = ModelLists & { saved: (provider: ProviderId) => SavedChoice | null }

/** Authors follow the Strategy choice. */
export const authorSources = (lists: ModelLists, defaults?: AiDefaults): Sources =>
  ({ ...lists, saved: (provider) => defaults ? sectionChoice(defaults, 'strategy', provider) : null })

/** The critic follows only the provider defaults. */
export const criticSources = (lists: ModelLists, defaults?: AiDefaults): Sources =>
  ({ ...lists, saved: (provider) => defaults ? providerDefault(defaults, provider) : null })

/**
 * Until the operator picks a model, a pick follows the saved choice, then the provider's own default. A saved choice shows
 * even while its list is not loaded; without one the model is then empty.
 */
export function resolvePick(pick: Pick, sources: Sources): Pick {
  if (pick.model) return pick
  const choice = sources.saved(pick.provider)
  if (choice) return { ...pick, model: choice.model, effort: choice.provider === 'openrouter' ? '' : choice.effort ?? '' }
  const models = pick.provider === 'openrouter' ? undefined : cliModels(sources, pick.provider)
  const model = pick.provider === 'openrouter' ? sources.openRouterModels?.[0] : models?.find(({ isDefault }) => isDefault) ?? models?.[0]
  return { ...pick, model: model?.id ?? '' }
}

/** Null when nothing usable is selected, so a run never starts with a model or effort that a loaded list does not offer. */
export function toChoice(pick: Pick, sources: Sources): ProviderChoice | null {
  const value = resolvePick(pick, sources)
  const { provider, model, effort } = value
  const list = provider === 'openrouter' ? sources.openRouterModels : cliModels(sources, provider)
  if (!list || !model || choiceProblem(value, sources)) return null
  // An OpenRouter choice must not carry an effort: the IPC schema is strict.
  return provider === 'openrouter' ? { provider, model } : { provider, model, ...(effort && { effort }) }
}
