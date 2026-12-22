import { describe, expect, it } from 'vitest'
import type { AiDefaults, ModelLists } from '../../../../shared/ai-defaults'
import type { ProviderId } from '../../../../shared/ai-provider'
import { authorSources, criticSources, resolvePick, toChoice } from './pick'

const codexModel = (id: string, isDefault = false) => ({ id, name: id, isDefault, efforts: ['low', 'high'], defaultEffort: 'low' })
const openRouterModel = (id: string) => ({ id, name: id, promptPrice: '0.000001', completionPrice: '0.000002', contextLength: 1000 })
const lists: ModelLists = {
  codexModels: [codexModel('gpt-first'), codexModel('gpt-main', true)],
  claudeModels: [codexModel('claude-first'), codexModel('claude-main', true)], openRouterModels: [openRouterModel('vendor/first'), openRouterModel('vendor/section')]
}
const defaults: AiDefaults = {
  codex: { model: 'gpt-first', effort: 'high' }, claude: { model: 'claude-main', effort: 'low' }, openRouter: { model: 'vendor/first' },
  sections: { research: null, contentStudio: null, strategy: { provider: 'openrouter', model: 'vendor/section' }, troubleshooting: null }
}
const withCodex = (model: string, effort: string | null): AiDefaults => ({ ...defaults, codex: { model, effort } })
const unset = (provider: ProviderId) => ({ provider, model: '', effort: '' })

describe('a pick the operator has not changed', () => {
  it('starts from the saved choice, else from the provider default', () => {
    expect(toChoice(unset('codex'), authorSources(lists, defaults))).toEqual({ provider: 'codex', model: 'gpt-first', effort: 'high' })
    expect(toChoice(unset('codex'), authorSources(lists))).toEqual({ provider: 'codex', model: 'gpt-main' })
    expect(toChoice(unset('claude'), authorSources(lists, defaults))).toEqual({ provider: 'claude', model: 'claude-main', effort: 'low' })
    expect(toChoice(unset('claude'), authorSources(lists))).toEqual({ provider: 'claude', model: 'claude-main' })
    expect(toChoice(unset('openrouter'), authorSources(lists))).toEqual({ provider: 'openrouter', model: 'vendor/first' })
  })

  it('follows the Strategy choice for an author and only the provider default for the critic', () => {
    expect(toChoice(unset('openrouter'), authorSources(lists, defaults))).toEqual({ provider: 'openrouter', model: 'vendor/section' })
    expect(toChoice(unset('openrouter'), criticSources(lists, defaults))).toEqual({ provider: 'openrouter', model: 'vendor/first' })
  })
})

it('keeps what the operator picked over the saved choice', () => {
  expect(toChoice({ provider: 'codex', model: 'gpt-main', effort: '' }, authorSources(lists, defaults))).toEqual({ provider: 'codex', model: 'gpt-main' })
})

it.each([
  ['a missing model', 'gpt-gone', null],
  ['an unsupported effort', 'gpt-main', 'ultra']
])('shows %s but never sends it', (_name, model, effort) => {
  const sources = authorSources(lists, withCodex(model, effort))
  expect(resolvePick(unset('codex'), sources)).toEqual({ provider: 'codex', model, effort: effort ?? '' })
  expect(toChoice(unset('codex'), sources)).toBeNull()
})

it.each([
  ['codex', { openRouterModels: lists.openRouterModels }, 'gpt-first'],
  ['claude', { codexModels: lists.codexModels }, 'claude-main'],
  ['openrouter', { codexModels: lists.codexModels }, 'vendor/section']
] as const)('shows the saved %s model while its list is not loaded, but never sends it', (provider, loaded, model) => {
  const sources = authorSources(loaded, defaults)
  expect(resolvePick(unset(provider), sources).model).toBe(model)
  expect(toChoice(unset(provider), sources)).toBeNull()
  // Nothing saved and nothing loaded: nothing to show.
  expect(resolvePick(unset(provider), authorSources(loaded)).model).toBe('')
})
