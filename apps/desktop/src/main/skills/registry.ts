import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { z } from 'zod'
import { ServiceError } from '../services/drafts'

// Third-party skills are untrusted until audited and pinned (SECURITY.md T11).
// The registry pins each upstream source to a commit and every file to a sha256.
// Only verified Markdown is exposed. Skill scripts are never loaded or run.

const sha256 = z.string().regex(/^[0-9a-f]{64}$/)
const relativePath = z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/)
const skillName = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(64)
const commitHash = z.string().regex(/^[0-9a-f]{40}$/)

const scriptEntry = z.object({
  file: relativePath,
  runtime: z.literal('python3'),
  imports: z.array(z.string()),
  reads: z.array(z.string()),
  writes: z.array(z.string()),
  network: z.boolean(),
  subprocess: z.boolean(),
  jsonOutput: z.boolean()
}).strict()

const skillEntry = z.object({
  name: skillName,
  path: relativePath,
  verdict: z.enum(['allowed', 'restricted', 'rejected']),
  restrictions: z.array(z.string().min(1)),
  requires: z.array(skillName),
  files: z.record(relativePath, sha256),
  scripts: z.array(scriptEntry)
}).strict().refine((skill) => skill.files['SKILL.md'] !== undefined, 'A skill must pin its SKILL.md')
  .refine((skill) => skill.scripts.every((script) => skill.files[script.file] !== undefined), 'Every script must be pinned')
  .refine((skill) => skill.verdict !== 'restricted' || skill.restrictions.length > 0, 'A restricted skill must list its restrictions')

const sourceEntry = z.object({
  id: skillName,
  repository: z.url({ protocol: /^https$/ }),
  commit: commitHash,
  license: z.string().min(1),
  licenseFile: relativePath,
  licenseSha256: sha256,
  auditedOn: z.iso.date(),
  skills: z.array(skillEntry).min(1)
}).strict()

export const skillRegistrySchema = z.object({
  schemaVersion: z.literal(1),
  sources: z.array(sourceEntry)
}).strict()

export type SkillRegistry = z.infer<typeof skillRegistrySchema>
export type SkillEntry = z.infer<typeof skillEntry>
type SkillSource = SkillRegistry['sources'][number]

export const skillInstructionsInput = z.strictObject({ sourceId: skillName, skillName })
export const skillInstructionsOutput = skillInstructionsInput.extend({
  commit: commitHash,
  verdict: z.enum(['allowed', 'restricted']),
  restrictions: skillEntry.shape.restrictions,
  instructions: z.string()
})

export const skillFrontmatterSchema = z.object({
  name: skillName,
  description: z.string().min(1).max(1024)
})

// Agent Skills frontmatter is YAML. Only the subset the audited sources use is
// accepted: `key: value` and folded `key: >-` / `key: >` blocks. Anything else
// fails closed instead of pulling in a YAML parser.
export function parseSkillFrontmatter(text: string): z.infer<typeof skillFrontmatterSchema> {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const end = lines.indexOf('---', 1)
  if (lines[0] !== '---' || end < 0) throw new Error('SKILL.md has no frontmatter block')
  const fields: Record<string, string> = {}
  const isContinuation = (index: number): boolean => index < end && /^[ \t]+\S/.test(lines[index] ?? '')
  for (let index = 1; index < end; index++) {
    const match = /^([a-z][a-z0-9-]*):[ \t]*(.*)$/.exec(lines[index] ?? '')
    if (!match?.[1] || match[2] === undefined) throw new Error(`Unsupported frontmatter line ${index + 1}`)
    const key = match[1]
    const raw = match[2]
    if (raw === '>-' || raw === '>') {
      const folded: string[] = []
      while (isContinuation(index + 1)) folded.push((lines[++index] ?? '').trim())
      fields[key] = folded.join(' ')
    } else if (/^[|>&*!'"[{]/.test(raw)) {
      throw new Error(`Unsupported YAML syntax for "${key}"`)
    } else {
      fields[key] = raw.trim()
    }
  }
  return skillFrontmatterSchema.parse(fields)
}

const hashBytes = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')
const hashFile = (path: string): string => hashBytes(readFileSync(path))

export async function bundledSkillsRoot(): Promise<string> {
  if (!process.versions.electron) return join(import.meta.dirname, '../../../../../skills')
  const { app } = await import('electron')
  return join(app.getAppPath(), app.isPackaged ? 'skills' : '../../skills')
}

export const readRegistry = (root: string): SkillRegistry =>
  skillRegistrySchema.parse(JSON.parse(readFileSync(join(root, 'registry.json'), 'utf8')))

/** The Markdown of one skill, only while its bytes are the audited ones. */
export function readPinnedInstructions(root: string, source: Pick<SkillSource, 'id'>, skill: SkillEntry): string {
  const bytes = readFileSync(join(root, source.id, skill.path, 'SKILL.md'))
  if (hashBytes(bytes) !== skill.files['SKILL.md']) throw new Error('Skill instructions differ from pin')
  const instructions = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  if (parseSkillFrontmatter(instructions).name !== skill.name) throw new Error('Skill name differs from pin')
  return instructions
}

export function readSkillInstructions(
  root: string,
  input: z.infer<typeof skillInstructionsInput>
): z.infer<typeof skillInstructionsOutput> {
  const sources = readRegistry(root).sources.filter((source) => source.id === input.sourceId)
  const [source] = sources
  // A wrong name is the client's mistake, not a failure of the app: only the checks below reach the local log.
  const unavailable = () => new ServiceError('NOT_FOUND', 'Request failed')
  if (sources.length !== 1 || !source) throw unavailable()
  const matches = source.skills.filter((skill) => skill.name === input.skillName)
  const [skill] = matches
  if (matches.length !== 1 || !skill || skill.verdict === 'rejected') throw unavailable()

  const instructions = readPinnedInstructions(root, source, skill)
  return {
    sourceId: source.id,
    skillName: skill.name,
    commit: source.commit,
    verdict: skill.verdict,
    restrictions: skill.restrictions,
    instructions
  }
}

/** For the bundled copy, which ships without scripts and data files. verifySource checks a full checkout. */
export function hasPinnedLicense(root: string, source: SkillSource): boolean {
  try {
    return hashFile(join(root, source.id, source.licenseFile)) === source.licenseSha256
  } catch {
    return false
  }
}

/** Compares a local copy of one skill with its pinned entry. `root` is the source checkout. */
export function verifySkill(root: string, skill: SkillEntry): string[] {
  const directory = join(root, ...skill.path.split('/'))
  let present: string[]
  try {
    present = readdirSync(directory, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/'))
  } catch {
    return [`${skill.name}: directory missing`]
  }
  const problems = present.filter((file) => skill.files[file] === undefined).map((file) => `${skill.name}: unpinned file ${file}`)
  for (const [file, expected] of Object.entries(skill.files)) {
    if (!present.includes(file)) problems.push(`${skill.name}: missing ${file}`)
    else if (hashFile(join(directory, file)) !== expected) problems.push(`${skill.name}: hash mismatch ${file}`)
  }
  if (problems.length === 0) {
    const { name } = parseSkillFrontmatter(readFileSync(join(directory, 'SKILL.md'), 'utf8'))
    if (name !== skill.name) problems.push(`${skill.name}: frontmatter name is ${name}`)
  }
  return problems
}

/** Verifies the license and every skill of one source. An empty list means the copy matches the pin. */
export function verifySource(root: string, source: SkillSource): string[] {
  let license: string
  try {
    license = hashFile(join(root, ...source.licenseFile.split('/')))
  } catch {
    return [`${source.id}: license file missing`]
  }
  const problems = license === source.licenseSha256 ? [] : [`${source.id}: license changed`]
  return problems.concat(source.skills.flatMap((skill) => verifySkill(root, skill)))
}
