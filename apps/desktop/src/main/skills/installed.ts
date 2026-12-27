import type { Dirent } from 'node:fs'
import { open, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { CliProvider } from '../../shared/ai-provider'
import type { InstalledSkill, InstalledSkills, SkillOrigin } from '../../shared/skills'
import { plainText } from '../services/plain-text'

// The skills in the operator's own Claude and Codex folders (YIN-79, SECURITY.md §6). For display only: nothing here reaches an AI.

/** Fixed folders under the home directory, and how deep a skill folder can be. The first folder wins for a repeated name. */
const FOLDERS: Record<CliProvider, { path: string; depth: number; origin: SkillOrigin }[]> = {
  claude: [
    // Also `synced/<account>/<skill>`, from claude.ai.
    { path: '.claude/skills', depth: 3, origin: 'personal' },
    // `<marketplace>/<plugin>/<version>/skills/<skill>`
    { path: '.claude/plugins/cache', depth: 5, origin: 'plugin' },
    // `<account>/<plugin>/skills/<skill>`
    { path: '.claude/plugins/synced', depth: 4, origin: 'plugin' }
  ],
  codex: [
    { path: '.agents/skills', depth: 1, origin: 'personal' },
    { path: '.codex/skills', depth: 1, origin: 'personal' },
    { path: '.codex/skills/.system', depth: 1, origin: 'builtIn' },
    { path: '.codex/plugins/cache', depth: 5, origin: 'plugin' }
  ]
}
/** Room for long frontmatter. The rest of the file is never read. */
const HEAD_BYTES = 16 * 1024
const MAX_NAME_LENGTH = 64
const MAX_DESCRIPTION_LENGTH = 1024

const isMissing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'ENOENT'
const hasSkill = (folder: string): Promise<boolean> => stat(join(folder, 'SKILL.md')).then((file) => file.isFile(), () => false)

type Found = { folder: string; name: string }

/** A linked folder counts when it is a skill itself, as for the CLIs. It is never searched, so a link cannot lead the search elsewhere. */
async function findSkills(folder: string, entries: Dirent[], depth: number): Promise<Found[]> {
  const found = await Promise.all(entries.map(async (entry): Promise<Found[]> => {
    const { name } = entry
    const linked = entry.isSymbolicLink()
    if (name.startsWith('.') || name === 'node_modules' || !(linked || entry.isDirectory())) return []
    const path = join(folder, name)
    const own = await hasSkill(path) ? [{ folder: path, name }] : []
    if (linked || depth === 1) return own
    // A plugin can be a skill and hold others. The other folders of a skill are its own files.
    const inside = own.length ? join(path, 'skills') : path
    // One folder that cannot be read never hides the others.
    return [...own, ...await findSkills(inside, await readdir(inside, { withFileTypes: true }).catch(() => []), depth - 1)]
  }))
  return found.flat()
}

function unquote(value: string): string {
  if (value.length > 1 && value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replaceAll("''", "'")
  if (value.length < 2 || !value.startsWith('"') || !value.endsWith('"')) return value
  try { return String(JSON.parse(value)) } catch { return value.slice(1, -1) }
}

/**
 * The top-level `name` and `description` of a SKILL.md. Tolerant, because the text is only shown. The strict reader of the audited
 * skills is parseSkillFrontmatter.
 */
export function readSkillSummary(head: string): { name?: string; description?: string } {
  const lines = head.replace(/^\uFEFF/, '').split(/\r?\n/).map((line) => line.trimEnd())
  const end = lines.indexOf('---', 1)
  if (lines[0] !== '---' || end < 0) return {}
  const field = (key: string, maxLength: number) => {
    const start = lines.findIndex((line, index) => index > 0 && index < end && line.startsWith(key + ':'))
    if (start < 0) return undefined
    const next = lines.findIndex((line, index) => index > start && /^\S/.test(line))
    const value = [lines[start]!.slice(key.length + 1), ...lines.slice(start + 1, next)].map((line) => line.trim()).join(' ').trim()
    // The header of a block: `>`, `>-`, `|2`. Line breaks do not matter here.
    return plainText(unquote(value.replace(/^[>|][-+\d]*(?=\s|$)/, '').trim()), maxLength)
  }
  const name = field('name', MAX_NAME_LENGTH), description = field('description', MAX_DESCRIPTION_LENGTH)
  return { ...(name && { name }), ...(description && { description }) }
}

async function readHead(path: string): Promise<string> {
  const file = await open(path)
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0)
    return buffer.toString('utf8', 0, bytesRead)
  } finally {
    await file.close()
  }
}

async function readSkill({ folder, name }: Found, origin: SkillOrigin): Promise<InstalledSkill> {
  const summary = await readHead(join(folder, 'SKILL.md')).then(readSkillSummary, () => ({ name: undefined, description: undefined }))
  const folderName = plainText(name, MAX_NAME_LENGTH) ?? '?'
  return summary.description
    ? { name: summary.name ?? folderName, description: summary.description, origin }
    : { name: folderName, description: null, origin }
}

async function listFor(home: string, provider: CliProvider): Promise<InstalledSkill[]> {
  const skills = new Map<string, InstalledSkill>()
  for (const { path, depth, origin } of FOLDERS[provider]) {
    const folder = join(home, path)
    // A missing folder means no skills. Any other failure is reported: it must not look like an empty account.
    const entries = await readdir(folder, { withFileTypes: true }).catch((error: unknown) => {
      if (isMissing(error)) return []
      throw error
    })
    const found = await findSkills(folder, entries, depth)
    for (const skill of await Promise.all(found.map((one) => readSkill(one, origin)))) {
      // The plugin cache keeps old versions, and the same skill is often in several folders.
      if (!skills.get(skill.name)?.description) skills.set(skill.name, skill)
    }
  }
  return [...skills.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'))
}

export async function listInstalledSkills(home: string): Promise<InstalledSkills> {
  const [claude, codex] = await Promise.all([listFor(home, 'claude'), listFor(home, 'codex')])
  return { claude, codex }
}
