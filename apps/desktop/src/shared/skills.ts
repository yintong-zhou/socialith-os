import type { CliProvider } from './ai-provider'

// Settings › Skills (YIN-79). Names and descriptions come from skill files: untrusted text, shown as plain text only.

export type SkillStage = 'research' | 'plan' | 'copy' | 'carousel' | 'reel' | 'story' | 'community' | 'analytics' | 'profile'
/** What the app itself does with a skill today: rules in the prompts for ideas and plans, local checks ported to TypeScript, or both checks and rules for post text. */
export type SkillUse = 'planning' | 'copy' | 'checks'

/** The content stages each pinned skill is for, and its use in the app. A test fails when a pinned skill has no entry. */
export const SKILL_ROLES: Partial<Record<string, { stages: SkillStage[]; use?: SkillUse }>> = {
  'ig-audit': { stages: ['analytics'] },
  'ig-caption': { stages: ['copy'], use: 'copy' },
  'ig-carousel': { stages: ['carousel'] },
  'ig-comment': { stages: ['community'] },
  'ig-dm': { stages: ['community'] },
  'ig-human': { stages: ['copy', 'carousel', 'reel'], use: 'copy' },
  'ig-plan': { stages: ['research', 'plan'], use: 'planning' },
  'ig-profile': { stages: ['profile'] },
  'ig-reel': { stages: ['reel'], use: 'checks' },
  'ig-reply': { stages: ['community'] },
  'ig-repurpose': { stages: ['copy'] },
  'ig-story': { stages: ['story'] },
  'ig-viral': { stages: ['research'] }
}

export type SkillRef = { sourceId: string; skillName: string }

export const INSTAGRAM_SKILLS = 'instagram-agent-skill'
/**
 * The skills of each kind of AI writing, in the order their rules apply (YIN-80). Fixed: no AI picks a skill. `caption` is title,
 * description and hashtags in every format. No AI run writes slides or Reel scripts yet: their rows wait for YIN-81.
 */
export const STAGE_SKILLS = {
  ideas: ['ig-plan'],
  plan: ['ig-plan'],
  caption: ['ig-caption', 'ig-human'],
  carousel: ['ig-carousel', 'ig-human'],
  reelScript: ['ig-reel', 'ig-human']
} as const satisfies Record<string, readonly string[]>
export type AiStage = keyof typeof STAGE_SKILLS

export type PinnedSkill = {
  name: string
  /** Null when the instructions differ from the pin: then nothing of the file is shown. */
  description: string | null
  verdict: 'allowed' | 'restricted' | 'rejected'
  /** English text of the registry. */
  restrictions: string[]
  /** Instructions and license are byte for byte the audited ones. */
  matchesPin: boolean
  /** Off means that no AI gets its instructions or its rules. */
  enabled: boolean
}
export type PinnedSource = { id: string; repository: string; commit: string; license: string; auditedOn: string; skills: PinnedSkill[] }

export type SkillOrigin = 'personal' | 'builtIn' | 'plugin'
/** `description` is null when the file cannot be read. `name` is then the name of its folder. */
export type InstalledSkill = { name: string; description: string | null; origin: SkillOrigin }
export type InstalledSkills = Record<CliProvider, InstalledSkill[]>
