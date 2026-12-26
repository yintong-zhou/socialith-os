import { and, eq } from 'drizzle-orm'
import { INSTAGRAM_SKILLS, STAGE_SKILLS, type AiStage, type PinnedSkill, type PinnedSource, type SkillRef } from '../../shared/skills'
import { ServiceError } from '../services/drafts'
import { disabledSkills } from '../storage/schema'
import type { Store } from '../storage/store'
import { hasPinnedLicense, parseSkillFrontmatter, readPinnedInstructions, readRegistry } from './registry'

// The operator's view of the pinned registry (YIN-79). Skills are on unless the operator turned them off, for every workspace.

const row = ({ sourceId, skillName }: SkillRef) => and(eq(disabledSkills.sourceId, sourceId), eq(disabledSkills.name, skillName))

/** Asked on every use, so turning a skill off also reaches an MCP session that is already open. */
export const isSkillEnabled = (store: Store, ref: SkillRef): boolean => !store.db.select().from(disabledSkills).where(row(ref)).get()

/** The skills whose rules one run follows: the fixed ones of its stage, without those the operator turned off. */
export const activeSkills = (store: Store, stage: AiStage): string[] =>
  STAGE_SKILLS[stage].filter((skillName) => isSkillEnabled(store, { sourceId: INSTAGRAM_SKILLS, skillName }))

/** Operator-only: no AI or MCP path changes it. */
export function setSkillEnabled(store: Store, root: string, { sourceId, skillName }: SkillRef, enabled: boolean): void {
  const skill = readRegistry(root).sources.find(({ id }) => id === sourceId)?.skills.find(({ name }) => name === skillName)
  if (!skill || skill.verdict === 'rejected') throw new ServiceError('NOT_FOUND', 'Skill not found')
  if (enabled) store.db.delete(disabledSkills).where(row({ sourceId, skillName })).run()
  else store.db.insert(disabledSkills).values({ sourceId, name: skillName }).onConflictDoNothing().run()
}

/** One changed file marks its own skill and never hides the others. Paths, hashes and instructions stay in main. */
export function listPinnedSkills(store: Store, root: string): PinnedSource[] {
  return readRegistry(root).sources.map((source) => {
    const licensed = hasPinnedLicense(root, source)
    const skills = source.skills.map((skill): PinnedSkill => {
      let description: string | null = null
      try {
        if (licensed) ({ description } = parseSkillFrontmatter(readPinnedInstructions(root, source, skill)))
      } catch { /* Shown as different from the pin. */ }
      const { name, verdict, restrictions } = skill
      return {
        name, description, verdict, restrictions, matchesPin: description !== null,
        enabled: verdict !== 'rejected' && isSkillEnabled(store, { sourceId: source.id, skillName: name })
      }
    })
    const { id, repository, commit, license, auditedOn } = source
    return { id, repository, commit, license, auditedOn, skills }
  })
}
