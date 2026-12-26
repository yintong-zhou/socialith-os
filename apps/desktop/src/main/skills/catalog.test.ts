import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { INSTAGRAM_SKILLS, SKILL_ROLES, STAGE_SKILLS } from '../../shared/skills'
import { it as italian } from '../../renderer/src/i18n/it'
import { openStore, type Store } from '../storage/store'
import { activeSkills, isSkillEnabled, listPinnedSkills, setSkillEnabled } from './catalog'
import { bundledSkillsRoot, readRegistry } from './registry'
import { SKILL_RULES } from './rules'

const sourceId = 'instagram-agent-skill'
let folder: string
let root: string
let store: Store
/** The bundled skills as electron-builder ships them: the registry, the license and the Markdown. */
beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'socialith-catalog-'))
  root = join(folder, 'skills')
  const bundled = await bundledSkillsRoot()
  for (const { id, licenseFile, skills } of readRegistry(bundled).sources) {
    for (const file of ['registry.json', join(id, licenseFile), ...skills.map(({ path }) => join(id, path, 'SKILL.md'))]) {
      mkdirSync(join(root, file, '..'), { recursive: true })
      cpSync(join(bundled, file), join(root, file))
    }
  }
  store = openStore(join(folder, 'data'), join(import.meta.dirname, '../../../drizzle'))
})
afterEach(() => { store.close(); rmSync(folder, { recursive: true, force: true }) })

const skills = () => listPinnedSkills(store, root).flatMap((source) => source.skills)
const named = (name: string) => skills().find((skill) => skill.name === name)!

it('lists the packaged copy as audited and on, without paths, hashes or instructions', () => {
  expect(skills()).toHaveLength(13)
  for (const skill of skills()) expect(skill).toMatchObject({ matchesPin: true, enabled: true, description: expect.stringMatching(/\S/) })
  const [source] = listPinnedSkills(store, root)
  expect(Object.keys(source!)).toEqual(['id', 'repository', 'commit', 'license', 'auditedOn', 'skills'])
  expect(Object.keys(source!.skills[0]!)).toEqual(['name', 'description', 'verdict', 'restrictions', 'matchesPin', 'enabled'])
  expect(JSON.stringify(source)).not.toContain('# ig-')
})

it('marks only the changed or missing skill, and every skill of a source with another license', () => {
  writeFileSync(join(root, sourceId, 'skills/ig-dm/SKILL.md'), '---\nname: ig-dm\ndescription: Tampered\n---\n')
  rmSync(join(root, sourceId, 'skills/ig-reel/SKILL.md'))
  expect(skills().filter(({ matchesPin }) => !matchesPin)).toMatchObject([{ name: 'ig-dm', description: null }, { name: 'ig-reel', description: null }])
  writeFileSync(join(root, sourceId, 'LICENSE'), 'Another license')
  expect(skills().some(({ matchesPin }) => matchesPin)).toBe(false)
})

it('remembers the skills that are off and refuses an unknown or rejected one', () => {
  const ref = { sourceId, skillName: 'ig-dm' }
  setSkillEnabled(store, root, ref, false)
  setSkillEnabled(store, root, ref, false)
  expect([isSkillEnabled(store, ref), named('ig-dm').enabled, named('ig-reply').enabled]).toEqual([false, false, true])
  setSkillEnabled(store, root, ref, true)
  expect(isSkillEnabled(store, ref)).toBe(true)

  expect(() => setSkillEnabled(store, root, { sourceId, skillName: 'unknown' }, false)).toThrow('Skill not found')
  expect(() => setSkillEnabled(store, root, { sourceId: 'other', skillName: 'ig-dm' }, false)).toThrow('Skill not found')
  const registry = readRegistry(root)
  registry.sources[0]!.skills.find(({ name }) => name === 'ig-dm')!.verdict = 'rejected'
  writeFileSync(join(root, 'registry.json'), JSON.stringify(registry))
  expect(() => setSkillEnabled(store, root, ref, true)).toThrow('Skill not found')
  expect(named('ig-dm').enabled).toBe(false)
})

it('gives each stage its fixed skills, in order, without the ones that are off', () => {
  expect(activeSkills(store, 'caption')).toEqual(['ig-caption', 'ig-human'])
  setSkillEnabled(store, root, { sourceId, skillName: 'ig-caption' }, false)
  expect([activeSkills(store, 'caption'), activeSkills(store, 'plan')]).toEqual([['ig-human'], ['ig-plan']])
})

it('has rules reviewed against the pinned commit of every skill a prompt follows', () => {
  const source = readRegistry(root).sources.find(({ id }) => id === INSTAGRAM_SKILLS)!
  const usable = source.skills.filter(({ verdict }) => verdict !== 'rejected').map(({ name }) => name)
  for (const name of Object.values(STAGE_SKILLS).flat()) expect(usable).toContain(name)
  // After a re-pin, read the new SKILL.md, update the rules and only then their commit (SKILL_SPEC.md, section 3).
  for (const { commit } of Object.values(SKILL_RULES)) expect(commit).toBe(source.commit)
  // The stages that have an AI run today.
  for (const stage of ['ideas', 'plan', 'caption'] as const) for (const name of STAGE_SKILLS[stage]) expect(Object.keys(SKILL_RULES)).toContain(name)
})

it('has a stage and Italian restrictions for every pinned skill', () => {
  const pinned = readRegistry(root).sources.flatMap((source) => source.skills)
  expect(Object.keys(SKILL_ROLES).sort()).toEqual(pinned.map(({ name }) => name).sort())
  expect(Object.keys(italian.skills.restrictionTexts).sort()).toEqual([...new Set(pinned.flatMap(({ restrictions }) => restrictions))].sort())
})
