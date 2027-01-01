import { sectionChoice, type AiDefaults, type ModelLists } from '../../../../shared/ai-defaults'
import type { CliProvider, ProviderChoice, ProviderId } from '../../../../shared/ai-provider'
import type { Comparison } from '../../../../shared/competitors'
import type { SocialithApi } from '../../../../shared/ipc'
import {
  nicheBriefFields, type NicheAuthorResult, type NicheBriefFields, type NicheGoal, type NicheRunStatus, type NicheSuggestionRequest
} from '../../../../shared/niche'
import { currentFields, toDraft } from './draft'
import { authorSources, toChoice } from './pick'

/** The three questions of a new strategy, as typed. */
export type Answers = { niche: string; audience: string; goal: NicheGoal | '' }
/** One call each, in this order. */
export type GuidedStep = 'models' | 'search' | 'write'
/** A search that ran to its end. Without a usable result the strategy goes on from the answers alone. */
export type SimilarProfiles = { niche: string; comparison: Comparison } | { niche: string; comparison: null; reason: 'no_results' | 'invalid_result' }
export type GuidedProposal = { kind: 'proposal'; author: NicheAuthorResult & { brief: NicheBriefFields }; similar: SimilarProfiles }
export type GuidedFailure = {
  kind: 'failed'; step: GuidedStep; provider: ProviderId; costUsd: string | null
  status: NicheRunStatus | 'error' | 'invalid_niche'
}

type ListApi = Pick<SocialithApi, 'listGenerationModels' | 'inspectOpenRouter' | 'listOpenRouterModels'>
type GuidedApi = ListApi & Pick<SocialithApi, 'researchCompetitors' | 'suggestNicheBrief'>
type CheckApi = Pick<SocialithApi, 'inspectAgent' | 'inspectClaude' | 'inspectOpenRouter'>
type Locale = 'en' | 'it'

/** What the operator saved for each part. Never another provider. */
export function guidedProviders(defaults: AiDefaults): { search: CliProvider; write: ProviderId } {
  return {
    search: sectionChoice(defaults, 'research')?.provider === 'claude' ? 'claude' : 'codex',
    write: sectionChoice(defaults, 'strategy')?.provider ?? 'codex'
  }
}

/** The providers that surely need a setup. A check without an answer does not count: the run itself says what is wrong. */
export async function missingProviders(api: CheckApi, defaults: AiDefaults): Promise<ProviderId[]> {
  const { search, write } = guidedProviders(defaults)
  const checks = [...new Set<ProviderId>([search, write])].map(async (provider) => {
    try {
      if (provider === 'openrouter') return (await api.inspectOpenRouter()).configured ? [] : [provider]
      const { account } = await (provider === 'codex' ? api.inspectAgent() : api.inspectClaude())
      return !account || account.status === 'authentication_required' ? [provider] : []
    } catch { return [] }
  })
  return (await Promise.all(checks)).flat()
}

export function guidedRequest(answers: Answers, comparisonId: string | null, author: ProviderChoice): NicheSuggestionRequest {
  return {
    comparisonId, niche: answers.niche.trim(), ...(answers.goal && { goal: answers.goal }),
    current: currentFields({ ...toDraft(null), audience: answers.audience }), mode: 'single', authors: [author], critic: null
  }
}

/** Only the list of this provider: a list takes the single slot of its CLI. */
async function listModels(
  api: ListApi, id: string, workspaceId: string, provider: ProviderId, locale: Locale
): Promise<ModelLists | { status: GuidedFailure['status'] }> {
  if (provider !== 'openrouter') {
    const listed = await api.listGenerationModels(id, workspaceId, provider, locale)
    if (listed.status !== 'ready') return { status: listed.status }
    return provider === 'codex' ? { codexModels: listed.models } : { claudeModels: listed.models }
  }
  // The list is a network call in main: only fetch it when a key can be used.
  if (!(await api.inspectOpenRouter()).configured) return { status: 'not_configured' }
  const listed = await api.listOpenRouterModels()
  return listed.status === 'completed' ? { openRouterModels: listed.models } : { status: listed.status }
}

/**
 * The model, then the search for similar profiles, then the strategy. One call at a time, because two of them can need the same CLI.
 * The list comes first: a saved model that is gone must not cost a search. Nothing is saved here except the profiles, by main.
 */
export async function createStrategy({ api, workspaceId, locale, answers, defaults, similar, begin, onSimilar }: {
  api: GuidedApi; workspaceId: string; locale: Locale; answers: Answers; defaults: AiDefaults
  /** An earlier search. The same niche is not searched again. */
  similar?: SimilarProfiles
  /** The id for the next call, or undefined once the operator has cancelled. Nothing starts without one. */
  begin: (step: GuidedStep) => string | undefined
  /** As soon as the search ends, so that a failure after it does not lose it. */
  onSimilar: (similar: SimilarProfiles) => void
}): Promise<GuidedProposal | GuidedFailure | { kind: 'cancelled' }> {
  const niche = answers.niche.trim()
  const providers = guidedProviders(defaults)
  let step: GuidedStep = 'models'
  const failed = (status: GuidedFailure['status'], costUsd: string | null = null): GuidedFailure | { kind: 'cancelled' } =>
    status === 'cancelled' ? { kind: 'cancelled' } : { kind: 'failed', step, provider: step === 'search' ? providers.search : providers.write, status, costUsd }
  // Stricter than the search, which would run for nothing.
  if (!nicheBriefFields.shape.niche.safeParse(niche).success) return failed('invalid_niche')
  try {
    const listId = begin(step)
    if (!listId) return { kind: 'cancelled' }
    const lists = await listModels(api, listId, workspaceId, providers.write, locale)
    if ('status' in lists) return failed(lists.status)
    const author = toChoice({ provider: providers.write, model: '', effort: '' }, authorSources(lists, defaults))
    if (!author) return failed('model_unavailable')

    let found = similar?.niche === niche ? similar : undefined
    if (!found) {
      step = 'search'
      const searchId = begin(step)
      if (!searchId) return { kind: 'cancelled' }
      const result = await api.researchCompetitors(searchId, workspaceId, niche, locale)
      if (result.status === 'completed') found = { niche, comparison: result.comparison }
      else if (result.status === 'no_results' || result.status === 'invalid_result') found = { niche, comparison: null, reason: result.status }
      else return failed(result.status)
      onSimilar(found)
    }

    step = 'write'
    const writeId = begin(step)
    if (!writeId) return { kind: 'cancelled' }
    const { authors: [result] } = await api.suggestNicheBrief(writeId, workspaceId, guidedRequest(answers, found.comparison?.id ?? null, author), locale)
    if (!result?.brief) return failed(result?.status ?? 'error', result?.costUsd)
    return { kind: 'proposal', author: { ...result, brief: result.brief }, similar: found }
  } catch { return failed('error') }
}
