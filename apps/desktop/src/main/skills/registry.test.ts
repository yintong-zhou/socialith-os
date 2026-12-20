import { createHash } from 'node:crypto'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { parseSkillFrontmatter, skillRegistrySchema, verifySource, type SkillRegistry } from './registry'

const skillsRoot = join(import.meta.dirname, '../../../../../skills')
const registryFile = join(skillsRoot, 'registry.json')
// Optional: a fresh download of the pinned commit, to prove the vendored copy still matches upstream.
const upstream = process.env['SOCIALITH_TEST_SKILL_SOURCE']
const sha = (text: string): string => createHash('sha256').update(text).digest('hex')

let root: string
let source: SkillRegistry['sources'][number]
const skillMd = '---\nname: demo-skill\ndescription: >-\n  Writes a synthetic caption\n  for tests.\n---\n\n# demo-skill\n'

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'socialith-skills-'))
  mkdirSync(join(root, 'skills', 'demo-skill'), { recursive: true })
  writeFileSync(join(root, 'LICENSE'), 'MIT synthetic')
  writeFileSync(join(root, 'skills', 'demo-skill', 'SKILL.md'), skillMd)
  writeFileSync(join(root, 'skills', 'demo-skill', 'tool.py'), 'print(1)\n')
  source = {
    id: 'synthetic', repository: 'https://example.test/skills', commit: 'a'.repeat(40), license: 'MIT',
    licenseFile: 'LICENSE', licenseSha256: sha('MIT synthetic'), auditedOn: '2026-12-20',
    skills: [{
      name: 'demo-skill', path: 'skills/demo-skill', verdict: 'allowed', restrictions: [], requires: [], scripts: [],
      files: { 'SKILL.md': sha(skillMd), 'tool.py': sha('print(1)\n') }
    }]
  }
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

it('parses the committed registry and keeps it internally consistent', () => {
  const registry = skillRegistrySchema.parse(JSON.parse(readFileSync(registryFile, 'utf8')))
  for (const { skills } of registry.sources) {
    const names = skills.map((skill) => skill.name)
    expect(new Set(names).size).toBe(names.length)
    for (const skill of skills) expect(names).toEqual(expect.arrayContaining(skill.requires))
  }
})

it('rejects a registry entry that does not pin its scripts or explain a restriction', () => {
  const skill = source.skills[0]
  const unpinned = { ...skill, scripts: [{ file: 'other.py', runtime: 'python3', imports: [], reads: [], writes: [], network: false, subprocess: false, jsonOutput: false }] }
  expect(skillRegistrySchema.safeParse({ schemaVersion: 1, sources: [{ ...source, skills: [unpinned] }] }).success).toBe(false)
  const restricted = { ...skill, verdict: 'restricted' }
  expect(skillRegistrySchema.safeParse({ schemaVersion: 1, sources: [{ ...source, skills: [restricted] }] }).success).toBe(false)
  const escaping = { ...skill, path: '../outside' }
  expect(skillRegistrySchema.safeParse({ schemaVersion: 1, sources: [{ ...source, skills: [escaping] }] }).success).toBe(false)
})

it('reads plain and folded frontmatter and fails closed on other YAML', () => {
  expect(parseSkillFrontmatter(skillMd)).toEqual({ name: 'demo-skill', description: 'Writes a synthetic caption for tests.' })
  expect(parseSkillFrontmatter('---\r\nname: a\r\ndescription: Plain text: with a colon\r\n---\r\n'))
    .toEqual({ name: 'a', description: 'Plain text: with a colon' })
  expect(() => parseSkillFrontmatter('---\nname: a\ndescription: |\n  literal\n---\n')).toThrow(/Unsupported/)
  expect(() => parseSkillFrontmatter('---\nname: a\n  stray: x\n---\n')).toThrow(/Unsupported/)
  expect(() => parseSkillFrontmatter('# no frontmatter')).toThrow(/frontmatter/)
})

it('accepts an unchanged copy and reports every kind of drift', () => {
  expect(verifySource(root, source)).toEqual([])

  appendFileSync(join(root, 'skills', 'demo-skill', 'tool.py'), 'import socket\n')
  writeFileSync(join(root, 'skills', 'demo-skill', 'planted.py'), 'print(2)\n')
  writeFileSync(join(root, 'LICENSE'), 'Proprietary')
  expect(verifySource(root, source)).toEqual([
    'synthetic: license changed',
    'demo-skill: unpinned file planted.py',
    'demo-skill: hash mismatch tool.py'
  ])

  unlinkSync(join(root, 'skills', 'demo-skill', 'tool.py'))
  expect(verifySource(root, source)).toContain('demo-skill: missing tool.py')
  rmSync(join(root, 'LICENSE'))
  expect(verifySource(root, source)).toEqual(['synthetic: license file missing'])
})

it('flags a SKILL.md whose name differs from its pinned entry', () => {
  const renamed = skillMd.replace('name: demo-skill', 'name: other-skill')
  writeFileSync(join(root, 'skills', 'demo-skill', 'SKILL.md'), renamed)
  source.skills[0]!.files['SKILL.md'] = sha(renamed)
  expect(verifySource(root, source)).toEqual(['demo-skill: frontmatter name is other-skill'])
})

it('keeps every vendored source identical to its pin', () => {
  const registry = skillRegistrySchema.parse(JSON.parse(readFileSync(registryFile, 'utf8')))
  expect(registry.sources.length).toBeGreaterThan(0)
  for (const pinned of registry.sources) expect(verifySource(join(skillsRoot, pinned.id), pinned)).toEqual([])
})

it.skipIf(!upstream)('matches a separately downloaded upstream checkout', () => {
  const registry = skillRegistrySchema.parse(JSON.parse(readFileSync(registryFile, 'utf8')))
  expect(verifySource(upstream as string, registry.sources[0]!)).toEqual([])
})
