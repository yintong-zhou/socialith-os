import { z } from 'zod'
import { generateFieldsRequest, type GenerateFieldsResult } from './content-fields'
import {
  MAX_RENDER_BODY_LENGTH, MAX_RENDER_HEADLINE_LENGTH, MAX_RENDER_PANELS, MAX_RENDER_TOPIC_LENGTH, type RenderPanel, type StudioRenderInput
} from './studio-render'

// YIN-81: Codex or Claude Code writes the text of the scenes of a Reel, or of the slides of a carousel, into the render form.

export type SceneFormat = StudioRenderInput['format']
/** Longer than any script the prompt asks for, and far below what a draft can hold. */
export const MAX_GENERATED_SCRIPT_LENGTH = 2000

const { provider, model, effort, brief, ideaId, slotId } = generateFieldsRequest.shape
export const generateScenesRequest = z.strictObject({
  format: z.enum(['reel', 'carousel']),
  provider, model, effort, brief, ideaId, slotId,
  /** Reel only: also write a script to read aloud, because the draft has none. */
  script: z.boolean(),
  /** The text now in the render form, which the run replaces. Null when the form is empty. */
  current: z.strictObject({
    topic: z.string().max(MAX_RENDER_TOPIC_LENGTH),
    panels: z.array(z.strictObject({
      headline: z.string().max(MAX_RENDER_HEADLINE_LENGTH), body: z.string().max(MAX_RENDER_BODY_LENGTH)
    })).max(MAX_RENDER_PANELS.carousel)
  }).nullable()
}).refine(({ brief, ideaId, slotId }) => Boolean(brief || ideaId || slotId),
  { path: ['brief'], message: 'A draft, linked idea or planned post is required' })
  .refine(({ format, script }) => !script || format === 'reel', { path: ['script'], message: 'Only a Reel has a script' })
export type GenerateScenesRequest = z.infer<typeof generateScenesRequest>

/** `script` is null unless the request asked for one. */
export type GeneratedScenes = { topic: string; panels: RenderPanel[]; script: string | null }
export type GenerateScenesResult =
  | { status: 'completed'; scenes: GeneratedScenes }
  | { status: Exclude<GenerateFieldsResult['status'], 'completed' | 'image_too_large'> }
