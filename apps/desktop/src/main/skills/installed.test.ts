import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { listInstalledSkills, readSkillSummary } from './installed'

let home: string
beforeEach(() => { home = mkdtempSync(join(tmpdir(), 'socialith-home-')) })
afterEach(() => rmSync(home, { recursive: true, force: true }))

function add(folder: string, text: string) {
  mkdirSync(join(home, folder), { recursive: true })
  writeFileSync(join(home, folder, 'SKILL.md'), text)
}
const skill = (name: string, description = 'About ' + name) => `---\nname: ${name}\ndescription: ${description}\n---\n\nSECRET BODY\n`

it('finds personal, built-in, plugin and claude.ai skills, each name once', async () => {
  add('.claude/skills/writer', skill('writer'))
  add('.claude/skills/synced/account/helper', skill('helper'))
  add('.claude/plugins/cache/market/tools/1.0.0/skills/lint', skill('lint', 'Old'))
  add('.claude/plugins/cache/market/tools/1.0.1/skills/lint', skill('lint', 'New'))
  add('.claude/plugins/synced/account/single', skill('single'))
  add('.claude/plugins/synced/account/single/skills/second', skill('second'))
  add('.claude/plugins/synced/account/tools/skills/writer', skill('writer', 'Plugin copy'))
  add('.codex/skills/.system/creator', skill('creator'))
  add('.agents/skills/shared', skill('shared'))
  add('.codex/skills/shared', skill('shared'))
  const { claude, codex } = await listInstalledSkills(home)
  expect(claude.map(({ name, origin }) => [name, origin])).toEqual([
    ['helper', 'personal'], ['lint', 'plugin'], ['second', 'plugin'], ['single', 'plugin'], ['writer', 'personal']
  ])
  expect(claude.at(-1)!.description).toBe('About writer')
  expect(codex).toEqual([
    { name: 'creator', description: 'About creator', origin: 'builtIn' }, { name: 'shared', description: 'About shared', origin: 'personal' }
  ])
  expect(JSON.stringify({ claude, codex })).not.toMatch(/SECRET|SKILL\.md|socialith-home/)
})

it('shows an unreadable skill by its folder name and skips folders that are not skills', async () => {
  add('.claude/skills/good', skill('good'))
  add('.claude/skills/broken', 'No frontmatter')
  add('.claude/skills/endless', '---\nname: endless\ndescription: ' + 'x'.repeat(20_000) + '\n---\n')
  add('.claude/skills/undescribed', '---\nname: other-name\n---\n')
  add('.claude/skills/good/examples/nested', skill('nested'))
  add('.claude/skills/.trash/removed', skill('removed'))
  add('.claude/skills/node_modules/package', skill('package'))
  mkdirSync(join(home, '.claude/skills/empty'))
  mkdirSync(join(home, '.claude/skills/folder/SKILL.md'), { recursive: true })
  writeFileSync(join(home, '.claude/skills/notes.txt'), 'x')
  expect((await listInstalledSkills(home)).claude.map(({ name, description }) => [name, description])).toEqual([
    ['broken', null], ['endless', null], ['good', 'About good'], ['undescribed', null]
  ])
})

it('reads a linked skill and never searches a linked folder', async () => {
  add('elsewhere/linked', skill('linked'))
  add('elsewhere/group/hidden', skill('hidden'))
  mkdirSync(join(home, '.claude/skills'), { recursive: true })
  symlinkSync(join(home, 'elsewhere/linked'), join(home, '.claude/skills/linked'), 'junction')
  symlinkSync(join(home, 'elsewhere/group'), join(home, '.claude/skills/group'), 'junction')
  symlinkSync(join(home, 'gone'), join(home, '.claude/skills/gone'), 'junction')
  expect((await listInstalledSkills(home)).claude.map(({ name }) => name)).toEqual(['linked'])
})

it('tells no skills from folders that cannot be read', async () => {
  expect(await listInstalledSkills(home)).toEqual({ claude: [], codex: [] })
  mkdirSync(join(home, '.claude'))
  writeFileSync(join(home, '.claude/skills'), 'A file in place of the folder')
  await expect(listInstalledSkills(home)).rejects.toThrow()
})

it.each([
  ['a plain value', 'name: a\ndescription: Use it: often', 'Use it: often'],
  ['a value on more lines', 'name: a\ndescription: One\n  two\n\n  three\nlicense: MIT', 'One two three'],
  ['folded and literal blocks', 'name: a\ndescription: >-\n  One\n  two\nmetadata:\n  description: Inner', 'One two'],
  ['a block with an indent', 'name: a\ndescription: |2-\n  One\n  two', 'One two'],
  ['a block that starts with a quote', 'name: a\ndescription: >\n  "Quoted" word', '"Quoted" word'],
  ['double quotes', String.raw`name: a` + '\n' + String.raw`description: "Say \"hi\" \u0041"`, 'Say "hi" A'],
  ['double quotes that are not JSON', String.raw`name: a` + '\n' + String.raw`description: "Bad \x escape"`, String.raw`Bad \x escape`],
  ['single quotes', "name: a\ndescription: 'It''s'", "It's"],
  ['bidi and control characters', 'name: a\ndescription: One\u202Etwo\u0007', 'One two']
])('reads %s', (_name, frontmatter, description) => {
  for (const text of [`---\n${frontmatter}\n---\nBody`, `\uFEFF---\r\n${frontmatter.replaceAll('\n', '\r\n')}\r\n---\r\nBody`]) {
    expect(readSkillSummary(text)).toEqual({ name: 'a', description })
  }
})

it('cuts long text and reads nothing without a closed frontmatter', () => {
  expect(readSkillSummary(skill('n'.repeat(99), 'd'.repeat(3000)))).toEqual({ name: 'n'.repeat(64), description: 'd'.repeat(1024) })
  for (const text of ['', 'name: a', '---\nname: a\ndescription: b', '---\nname: a\ndescription:\n---'.replace('name: a\n', '')]) {
    expect(readSkillSummary(text)).toEqual({})
  }
})
