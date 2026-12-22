import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { aiDefaultsPatch, codexProblem } from '../../shared/ai-defaults'
import { codexTurnOptions, createAiDefaults } from './ai-defaults'

const none = { codex: null, openRouter: null }
const codex = { model: 'gpt-synthetic', effort: 'high' }
const openRouter = { model: 'vendor/model:free' }
let folder: string
let file: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'socialith-defaults-'))
  file = join(folder, 'ai-defaults.json')
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

describe('saved defaults', () => {
  it('survive a restart, change one provider at a time and reset to the provider default', () => {
    expect(createAiDefaults(file).read()).toEqual(none)
    expect(createAiDefaults(file).save({ codex })).toEqual({ codex, openRouter: null })
    expect(createAiDefaults(file).save({ openRouter })).toEqual({ codex, openRouter })
    expect(createAiDefaults(file).read()).toEqual({ codex, openRouter })
    createAiDefaults(file).save({ codex: null })
    expect(createAiDefaults(file).read()).toEqual({ codex: null, openRouter })
    expect(existsSync(file + '.tmp')).toBe(false)
  })

  it.each([
    ['broken JSON', '{'],
    ['another shape', '[]'],
    ['an invalid model', JSON.stringify({ codex: { model: '--config evil', effort: null }, openRouter: null })]
  ])('are empty when the file holds %s, and can be saved again', (_name, content) => {
    writeFileSync(file, content)
    expect(createAiDefaults(file).read()).toEqual(none)
    createAiDefaults(file).save({ codex })
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ codex, openRouter: null })
  })

  it.each([
    [{ codex: { model: 'a b', effort: null }, openRouter }, { codex: null, openRouter }],
    [{ codex, openRouter: 'vendor/model' }, { codex, openRouter: null }]
  ])('keep one provider when the other is invalid, also after a save', (content, expected) => {
    writeFileSync(file, JSON.stringify(content))
    expect(createAiDefaults(file).read()).toEqual(expected)
    createAiDefaults(file).save({})
    expect(createAiDefaults(file).read()).toEqual(expected)
  })

  it('tolerate missing and unknown keys in the file', () => {
    writeFileSync(file, JSON.stringify({ codex, later: {} }))
    expect(createAiDefaults(file).read()).toEqual({ codex, openRouter: null })
  })
})

it('accepts only known providers and well-formed values from the renderer', () => {
  expect(aiDefaultsPatch.safeParse({ codex: null }).success).toBe(true)
  for (const patch of [
    { codex: { model: 'a b', effort: null } }, { codex: { model: 'a' } }, { codex: { model: 'a', effort: 'HIGH!' } },
    { openRouter: { model: 'v/m', effort: 'high' } }, { claude: { model: 'x' } }
  ]) expect(aiDefaultsPatch.safeParse(patch).success).toBe(false)
})

it('turns the Codex default into turn options', () => {
  expect(codexTurnOptions({ codex, openRouter: null })).toEqual(codex)
  expect(codexTurnOptions({ codex: { model: 'a', effort: null }, openRouter })).toEqual({ model: 'a' })
  expect(codexTurnOptions({ codex: null, openRouter })).toEqual({})
})

it('names the part of a choice the model list does not offer', () => {
  const models = [{ id: 'a', name: 'A', isDefault: true, efforts: ['low'], defaultEffort: 'low' }]
  expect(codexProblem(models, 'a')).toBeNull()
  expect(codexProblem(models, 'a', 'low')).toBeNull()
  expect(codexProblem(models, 'a', 'high')).toBe('effort')
  expect(codexProblem(models, 'b', 'low')).toBe('model')
  expect(codexProblem([], 'a')).toBe('model')
})
