import { z } from 'zod'
import type { AgentTurnStatus } from './agent'
import type { ProviderRunStatus, RunCost } from './ai-provider'
import { CAPTION_HASHTAG_LIMIT, CAPTION_VISIBLE_CHARACTERS } from './caption-lint'
import { providerChoice } from './niche'
import { CONTENT_FORMATS, MAX_CAPTION_LENGTH, MAX_SCRIPT_LENGTH, PLATFORMS, studioId } from './studio'

/** AI-generated title, description and hashtags for a draft (YIN-64). Generating never saves, approves or publishes. */
export const TONES = ['professional', 'friendly', 'playful', 'inspirational', 'informative'] as const
export const CONTENT_FIELDS = ['title', 'description', 'hashtags'] as const
export type Tone = typeof TONES[number]
export type ContentField = typeof CONTENT_FIELDS[number]

/** On Instagram the title is the caption's first line: the part shown before "more". */
export const MAX_TITLE_LENGTH = CAPTION_VISIBLE_CHARACTERS
/** Leaves room for the title and hashtags in one caption. */
export const MAX_DESCRIPTION_LENGTH = 1800
/** Images of the post one run can look at. */
export const MAX_POST_IMAGES = 10
export const MAX_HASHTAGS = CAPTION_HASHTAG_LIMIT
/** The characters caption-lint counts as a hashtag. */
export const HASHTAG = /^#[A-Za-z0-9_]{1,50}$/

/** Model ID and reasoning effort as Codex and Claude Code list them. */
export const codexModelId = z.string().regex(/^[\w.:-]{1,100}$/)
export const codexEffort = z.string().regex(/^[a-z_]{1,20}$/)
/** A model of either CLI. Claude Code does not report its default effort: `defaultEffort` is then null. */
export type CodexModel = { id: string; name: string; isDefault: boolean; efforts: string[]; defaultEffort: string | null
  /** The CLI says the model cannot look at images. */
  textOnly?: true
}
export type ModelListResult = { status: 'ready'; models: CodexModel[] } | { status: Exclude<AgentTurnStatus, 'ready'> }

export const generateFieldsRequest = z.strictObject({
  platform: z.enum(PLATFORMS),
  format: z.enum(CONTENT_FORMATS).nullable(),
  tone: z.enum(TONES),
  choice: providerChoice,
  fields: z.array(z.enum(CONTENT_FIELDS)).min(1).refine((fields) => new Set(fields).size === fields.length),
  /** The draft's caption and script. */
  brief: z.string().trim().max(MAX_CAPTION_LENGTH + MAX_SCRIPT_LENGTH + 2),
  ideaId: studioId.nullable(),
  /** The planned post the draft fills. It says what the post is about, so it is enough on its own. */
  slotId: studioId.nullable(),
  /** Images of the draft the operator lets the AI look at, in the order of the post. Enough on their own too. */
  imageIds: z.array(studioId).max(MAX_POST_IMAGES).refine((ids) => new Set(ids).size === ids.length),
  /** Current field values: a regenerated field must differ from its own and stay consistent with the others. */
  current: z.strictObject({
    title: z.string().max(MAX_TITLE_LENGTH), description: z.string().max(MAX_DESCRIPTION_LENGTH), hashtags: z.string().max(400)
  })
}).refine(({ brief, ideaId, slotId, imageIds }) => Boolean(brief || ideaId || slotId || imageIds.length),
  { path: ['brief'], message: 'A draft, linked idea, planned post or image is required' })
  .refine(({ choice, imageIds }) => choice.provider !== 'openrouter' || imageIds.length === 0,
    { path: ['imageIds'], message: 'OpenRouter runs are text only' })
export type GenerateFieldsRequest = z.infer<typeof generateFieldsRequest>
export type GeneratedFields = { title: string; description: string; hashtags: string[] }
export type GenerateFieldsResult =
  | { status: 'completed'; fields: Partial<GeneratedFields> } & RunCost
  | { status: Exclude<ProviderRunStatus, 'completed'> | 'invalid_result' | 'image_too_large' } & RunCost

/** The generated fields that repeat their previous text. The order and case of hashtags do not count. */
export function unchangedFields(previous: GenerateFieldsRequest['current'], generated: Partial<GeneratedFields>): ContentField[] {
  const tags = (text: string): string => text.toLowerCase().split(/\s+/).filter(Boolean).sort().join(' ')
  return CONTENT_FIELDS.filter((field) => field === 'hashtags'
    ? generated.hashtags && tags(generated.hashtags.join(' ')) === tags(previous.hashtags)
    : generated[field]?.trim() === previous[field].trim())
}

/** Title, description and hashtags as one caption, hashtags last and below the fold. */
export function composeCaption({ title, description, hashtags }: { title: string; description: string; hashtags: string }): string {
  return [title, description, hashtags].map((part) => part.trim()).filter(Boolean).join('\n\n')
}
