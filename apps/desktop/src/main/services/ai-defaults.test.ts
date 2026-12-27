import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  aiDefaultsPatch, choiceProblem, codexProblem, providerDefault, sectionChoice, type AiDefaults, type SavedChoice
} from '../../shared/ai-defaults'
import { cliTurnOptions, createAiDefaults } from './ai-defaults'

const codex = { model: 'gpt-synthetic', effort: 'high' }
const openRouter = { model: 'vendor/model:free' }
const codexChoice: SavedChoice = { provider: 'codex', model: 'gpt-section', effort: null }
const claudeChoice: SavedChoice = { provider: 'claude', model: 'claude-section', effort: 'low' }
const openRouterChoice: SavedChoice = { provider: 'openrouter', model: 'vendor/section' }
const noSections = { research: null, contentStudio: null, strategy: null, troubleshooting: null }
const state = ({ sections, ...providers }: { codex?: AiDefaults['codex']; claude?: AiDefaults['claude']; openRouter?: AiDefaults['openRouter']; sections?: Partial<AiDefaults['sections']> } = {}): AiDefaults =>
  ({ codex: null, claude: null, openRouter: null, ...providers, sections: { ...noSections, ...sections } })
let folder: string
let file: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'socialith-defaults-'))
  file = join(folder, 'ai-defaults.json')
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

describe('saved defaults', () => {
  it('survive a restart, change one provider or section at a time and reset', () => {
    const save = (patch: Parameters<ReturnType<typeof createAiDefaults>['save']>[0]) => {
      const saved = createAiDefaults(file).save(patch)
      expect(createAiDefaults(file).read()).toEqual(saved)
      return saved
    }
    expect(createAiDefaults(file).read()).toEqual(state())
    expect(save({ codex })).toEqual(state({ codex }))
    expect(save({ sections: { strategy: openRouterChoice } })).toEqual(state({ codex, sections: { strategy: openRouterChoice } }))
    expect(save({ sections: { research: codexChoice } }))
      .toEqual(state({ codex, sections: { research: codexChoice, strategy: openRouterChoice } }))
    expect(save({ openRouter })).toEqual(state({ codex, openRouter, sections: { research: codexChoice, strategy: openRouterChoice } }))
    expect(save({ codex: null, sections: { strategy: null } })).toEqual(state({ openRouter, sections: { research: codexChoice } }))
    expect(existsSync(file + '.tmp')).toBe(false)
  })

  it.each([
    ['broken JSON', '{'],
    ['another shape', '[]'],
    ['an invalid model', JSON.stringify({ codex: { model: '--config evil', effort: null }, openRouter: null })]
  ])('are empty when the file holds %s, and can be saved again', (_name, content) => {
    writeFileSync(file, content)
    expect(createAiDefaults(file).read()).toEqual(state())
    createAiDefaults(file).save({ codex })
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(state({ codex }))
  })

  it.each([
    ['an invalid Codex default', { codex: { model: 'a b', effort: null }, openRouter }, state({ openRouter })],
    ['an invalid OpenRouter default', { codex, openRouter: 'vendor/model' }, state({ codex })],
    ['an invalid section', { codex, openRouter, sections: { research: { provider: 'codex' }, strategy: openRouterChoice } },
      state({ codex, openRouter, sections: { strategy: openRouterChoice } })],
    ['a provider the section does not support', { codex, sections: { research: openRouterChoice, contentStudio: codexChoice } },
      state({ codex, sections: { contentStudio: codexChoice } })],
    ['sections of another shape', { codex, sections: 'all' }, state({ codex })]
  ])('drop only %s, also after a save', (_name, content, expected) => {
    writeFileSync(file, JSON.stringify(content))
    expect(createAiDefaults(file).read()).toEqual(expected)
    createAiDefaults(file).save({})
    expect(createAiDefaults(file).read()).toEqual(expected)
  })

  it('are not replaced by empty ones when the file cannot be read', () => {
    // A folder in its place gives a read error other than a missing file on every platform.
    mkdirSync(file)
    expect(() => createAiDefaults(file).read()).toThrow('EISDIR')
    expect(() => createAiDefaults(file).save({ codex })).toThrow('EISDIR')
    expect(existsSync(file + '.tmp')).toBe(false)
  })

  it('read a YIN-67 file without sections, and ignore missing and unknown keys', () => {
    writeFileSync(file, JSON.stringify({ codex, openRouter }))
    expect(createAiDefaults(file).read()).toEqual(state({ codex, openRouter }))
    writeFileSync(file, JSON.stringify({ codex, later: {}, sections: { later: codexChoice } }))
    expect(createAiDefaults(file).read()).toEqual(state({ codex }))
  })
})

it('accepts only known providers, sections and well-formed values from the renderer', () => {
  for (const patch of [{ codex: null }, { sections: {} }, { sections: { research: null, strategy: openRouterChoice } },
    { claude: { model: 'claude-synthetic', effort: 'max' } }, { sections: { research: claudeChoice, contentStudio: claudeChoice } },
    { sections: { contentStudio: openRouterChoice } }]) {
    expect(aiDefaultsPatch.safeParse(patch).success).toBe(true)
  }
  for (const patch of [
    { codex: { model: 'a b', effort: null } }, { codex: { model: 'a' } }, { codex: { model: 'a', effort: 'HIGH!' } },
    { openRouter: { model: 'v/m', effort: 'high' } }, { claude: { model: 'x' } },
    { sections: { research: openRouterChoice } },
    { sections: { strategy: { provider: 'claude', model: 'x' } } }, { sections: { strategy: { ...openRouterChoice, effort: 'high' } } },
    { sections: { agent: codexChoice } }
  ]) expect(aiDefaultsPatch.safeParse(patch).success).toBe(false)
})

describe('sectionChoice', () => {
  const defaults = state({ codex, openRouter, sections: { research: codexChoice, strategy: openRouterChoice } })

  it('prefers the override, then the default of the starting provider, then nothing', () => {
    expect(sectionChoice(defaults, 'research')).toEqual(codexChoice)
    expect(sectionChoice(defaults, 'strategy')).toEqual(openRouterChoice)
    expect(sectionChoice(defaults, 'contentStudio')).toEqual({ provider: 'codex', ...codex })
    // An OpenRouter default alone never moves a section to the paid provider.
    expect(sectionChoice(state({ openRouter }), 'strategy')).toBeNull()
  })

  it('stays on the provider it is asked for', () => {
    expect(sectionChoice(defaults, 'strategy', 'openrouter')).toEqual(openRouterChoice)
    expect(sectionChoice(defaults, 'strategy', 'codex')).toEqual({ provider: 'codex', ...codex })
    expect(sectionChoice(state({ sections: { strategy: openRouterChoice } }), 'strategy', 'codex')).toBeNull()
    expect(providerDefault(defaults, 'openrouter')).toEqual({ provider: 'openrouter', ...openRouter })
  })
})

it('turns a CLI choice into turn options that always name its provider', () => {
  expect(cliTurnOptions({ provider: 'codex', ...codex })).toEqual({ provider: 'codex', ...codex })
  expect(cliTurnOptions(codexChoice)).toEqual({ provider: 'codex', model: 'gpt-section' })
  expect(cliTurnOptions(claudeChoice)).toEqual(claudeChoice)
  expect(cliTurnOptions(null)).toEqual({})
  expect(() => cliTurnOptions(openRouterChoice)).toThrow()
})

it('names the part of a choice the model list does not offer', () => {
  const codexModels = [{ id: 'a', name: 'A', isDefault: true, efforts: ['low'], defaultEffort: 'low' }]
  expect(codexProblem(codexModels, 'a')).toBeNull()
  expect(codexProblem(codexModels, 'a', 'low')).toBeNull()
  expect(codexProblem(codexModels, 'a', 'high')).toBe('effort')
  expect(codexProblem(codexModels, 'b', 'low')).toBe('model')
  expect(codexProblem([], 'a')).toBe('model')
  // Each provider is checked against its own list, and only once that list is loaded.
  expect(choiceProblem(codexChoice, { codexModels })).toBe('model')
  expect(choiceProblem(claudeChoice, { codexModels })).toBeNull()
  expect(choiceProblem(claudeChoice, { codexModels, claudeModels: codexModels })).toBe('model')
  expect(choiceProblem({ provider: 'claude', model: 'a', effort: 'high' }, { claudeModels: codexModels })).toBe('effort')
  expect(choiceProblem(openRouterChoice, { codexModels })).toBeNull()
  expect(choiceProblem(openRouterChoice, { codexModels, openRouterModels: [] })).toBe('model')
})
