import { describe, expect, it, vi } from 'vitest'
import type { AgentAccount, AgentSettings, ClaudeSettings } from '../../../../shared/agent'
import type { AiDefaults } from '../../../../shared/ai-defaults'
import type { ComparisonResult } from '../../../../shared/competitors'
import { nicheSuggestionRequest, type NicheAuthorResult, type NicheSuggestionRequest } from '../../../../shared/niche'
import { createStrategy, guidedRequest, missingProviders, type Answers, type GuidedStep, type SimilarProfiles } from './guided'

const comparison = { id: '7d0b5a2e-4f7c-4b9e-9d55-0d9f3f7c1a11', niche: 'Synthetic niche', createdAt: 1, competitors: [] }
const answers: Answers = { niche: ' Synthetic niche ', audience: 'Synthetic audience', goal: 'contacts' }
const none = { codex: null, claude: null, openRouter: null, sections: { research: null, contentStudio: null, strategy: null, troubleshooting: null } } satisfies AiDefaults
const model = { id: 'gpt-main', name: 'gpt-main', isDefault: true, efforts: ['low'], defaultEffort: 'low' }
const brief = { niche: 'Synthetic niche', audience: 'a', positioning: 'p', voice: 'v', pillars: ['1', '2', '3'], formats: [] }

function setup({ search = { status: 'completed', comparison }, write = { status: 'completed', costUsd: null, brief }, models = [model], cancelAfter }: {
  search?: ComparisonResult; write?: Omit<NicheAuthorResult, 'choice'>; models?: (typeof model)[]; cancelAfter?: GuidedStep
} = {}) {
  const steps: GuidedStep[] = []
  const requests: NicheSuggestionRequest[] = []
  const api = {
    listGenerationModels: vi.fn(async () => ({ status: 'ready' as const, models })),
    inspectOpenRouter: vi.fn(async () => ({ configured: true, encryptionAvailable: true })),
    listOpenRouterModels: vi.fn(async () => ({
      status: 'completed' as const, models: [{ id: 'vendor/model', name: 'Model', promptPrice: '0.1', completionPrice: '0.1', contextLength: 1 }]
    })),
    researchCompetitors: vi.fn(async () => search),
    suggestNicheBrief: vi.fn(async (_id: string, _workspaceId: string, request: NicheSuggestionRequest) => {
      requests.push(request)
      return { authors: [{ choice: request.authors[0]!, ...write }] }
    })
  }
  const onSimilar = vi.fn<(similar: SimilarProfiles) => void>()
  const run = (similar?: SimilarProfiles, defaults: AiDefaults = none, own = answers) => createStrategy({
    api, workspaceId: 'w', locale: 'en', answers: own, defaults, similar, onSimilar,
    begin: (step) => { if (cancelAfter && steps.includes(cancelAfter)) return undefined; steps.push(step); return step }
  })
  return { api, steps, requests, onSimilar, run }
}

describe('the chain behind a new strategy', () => {
  it('lists the models, searches, then writes with the saved profiles', async () => {
    const { steps, requests, onSimilar, run } = setup()
    expect(await run()).toMatchObject({ kind: 'proposal', author: { brief }, similar: { comparison } })
    expect(steps).toEqual(['models', 'search', 'write'])
    expect(onSimilar).toHaveBeenCalledWith({ niche: 'Synthetic niche', comparison })
    expect(requests).toEqual([{
      comparisonId: comparison.id, niche: 'Synthetic niche', goal: 'contacts', current: { audience: 'Synthetic audience' }, mode: 'single',
      authors: [{ provider: 'codex', model: 'gpt-main' }], critic: null
    }])
    expect(nicheSuggestionRequest.safeParse(requests[0]).success).toBe(true)
  })

  it.each(['no_results', 'invalid_result'] as const)('goes on without profiles after %s', async (status) => {
    const { requests, onSimilar, run } = setup({ search: { status } })
    expect(await run()).toMatchObject({ kind: 'proposal', similar: { comparison: null, reason: status } })
    expect(onSimilar).toHaveBeenCalledOnce()
    expect(requests[0]?.comparisonId).toBeNull()
  })

  it('stops at any other failure of the search', async () => {
    const { api, onSimilar, run } = setup({ search: { status: 'rate_limited' } })
    expect(await run()).toMatchObject({ kind: 'failed', step: 'search', provider: 'codex', status: 'rate_limited' })
    expect(onSimilar).not.toHaveBeenCalled()
    expect(api.suggestNicheBrief).not.toHaveBeenCalled()
  })

  it('does not repeat a search for the same niche, and searches again for another one', async () => {
    const failing = setup({ write: { status: 'invalid_result', costUsd: '0.01' } })
    expect(await failing.run()).toMatchObject({ kind: 'failed', step: 'write', status: 'invalid_result', costUsd: '0.01' })
    const kept = failing.onSimilar.mock.calls[0]?.[0]
    const retry = setup()
    expect(await retry.run(kept)).toMatchObject({ kind: 'proposal', similar: kept })
    expect(retry.steps).toEqual(['models', 'write'])
    const other = setup()
    await other.run(kept, none, { ...answers, niche: 'Another niche' })
    expect(other.steps).toEqual(['models', 'search', 'write'])
  })

  it.each(['models', 'search'] as const)('starts nothing after a cancel during %s, also when the call still completes', async (cancelAfter) => {
    const { api, steps, run } = setup({ cancelAfter })
    expect(await run()).toEqual({ kind: 'cancelled' })
    expect(steps.at(-1)).toBe(cancelAfter)
    expect(api.suggestNicheBrief).not.toHaveBeenCalled()
  })

  it('reports a cancelled call as a cancel, not as a failure', async () => {
    expect(await setup({ search: { status: 'cancelled' } }).run()).toEqual({ kind: 'cancelled' })
    expect(await setup({ write: { status: 'cancelled', costUsd: null } }).run()).toEqual({ kind: 'cancelled' })
  })

  it('asks for a model before it spends a search', async () => {
    const { api, run } = setup({ models: [] })
    expect(await run()).toMatchObject({ kind: 'failed', step: 'models', status: 'model_unavailable' })
    expect(api.researchCompetitors).not.toHaveBeenCalled()
  })

  it('refuses a niche that the suggestion would refuse, before any call', async () => {
    const { steps, run } = setup()
    expect(await run(undefined, none, { ...answers, niche: 'a\u202Eb' })).toMatchObject({ kind: 'failed', status: 'invalid_niche' })
    expect(steps).toEqual([])
  })

  it('loads only the list of the provider saved for Strategy', async () => {
    const { api, requests, run } = setup()
    await run(undefined, { ...none, sections: { ...none.sections, strategy: { provider: 'openrouter', model: 'vendor/model' } } })
    expect(api.listGenerationModels).not.toHaveBeenCalled()
    expect(requests[0]?.authors).toEqual([{ provider: 'openrouter', model: 'vendor/model' }])
  })

  it('says which step an exception belongs to', async () => {
    const { api, run } = setup()
    api.researchCompetitors.mockRejectedValueOnce(new Error('Synthetic'))
    expect(await run()).toMatchObject({ kind: 'failed', step: 'search', status: 'error' })
  })
})

it('leaves out an answer that was not given', () => {
  const request = guidedRequest({ niche: 'x', audience: ' ', goal: '' }, null, { provider: 'codex', model: 'm' })
  expect(request).toStrictEqual({ comparisonId: null, niche: 'x', current: null, mode: 'single', authors: [{ provider: 'codex', model: 'm' }], critic: null })
})

describe('the check before the first run', () => {
  const settings = (status?: AgentAccount['status']): AgentSettings & ClaudeSettings =>
    ({ account: status ? { status, plan: null } : null, usual: null, executable: null, signInCommand: null, detected: null })
  const api = (codex: () => Promise<AgentSettings>, claude = async () => settings('ready')) =>
    ({ inspectAgent: vi.fn(codex), inspectClaude: vi.fn(claude), inspectOpenRouter: vi.fn(async () => ({ configured: false, encryptionAvailable: true })) })

  it('names a provider without an executable or a sign-in, and checks only the ones in use', async () => {
    const missing = api(async () => settings())
    expect(await missingProviders(missing, none)).toEqual(['codex'])
    expect(missing.inspectAgent).toHaveBeenCalledOnce()
    expect(missing.inspectClaude).not.toHaveBeenCalled()
    expect(missing.inspectOpenRouter).not.toHaveBeenCalled()
    expect(await missingProviders(api(async () => settings('authentication_required')), none)).toEqual(['codex'])
    const mixed: AiDefaults = { ...none, sections: { ...none.sections, research: { provider: 'claude', model: 'm', effort: null }, strategy: { provider: 'openrouter', model: 'v/m' } } }
    expect(await missingProviders(api(async () => settings()), mixed)).toEqual(['openrouter'])
  })

  it('never blocks when a check has no answer', async () => {
    expect(await missingProviders(api(async () => settings('ready')), none)).toEqual([])
    expect(await missingProviders(api(async () => settings('unavailable')), none)).toEqual([])
    expect(await missingProviders(api(() => Promise.reject(new Error('Synthetic'))), none)).toEqual([])
  })
})
