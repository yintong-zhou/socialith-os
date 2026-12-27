import { z } from 'zod'
import type { RunCost } from './ai-provider'
import { generateFieldsRequest, type GenerateFieldsResult } from './content-fields'
import {
  MAX_RENDER_BODY_LENGTH, MAX_RENDER_HEADLINE_LENGTH, MAX_RENDER_PANELS, MAX_RENDER_TOPIC_LENGTH, type RenderPanel, type StudioRenderInput
} from './studio-render'

// YIN-81: the AI writes the text of the scenes of a Reel, or of the slides of a carousel, into the render form.

export type SceneFormat = StudioRenderInput['format']
/** Longer than any script the prompt asks for, and far below what a draft can hold. */
export const MAX_GENERATED_SCRIPT_LENGTH = 2000
/** Four scenes of this length stay under the 45 seconds a voice may last, read at the speed measured for ADR 0010. */
export const MAX_SPOKEN_LENGTH = 120
/** A panel of the form. `spoken` is what a voice says over a Reel scene (ADR 0010): the renderer does not take it. */
export type ScenePanel = RenderPanel & { spoken?: string }

const { choice, brief, ideaId, slotId } = generateFieldsRequest.shape
export const generateScenesRequest = z.strictObject({
  format: z.enum(['reel', 'carousel']),
  choice, brief, ideaId, slotId,
  /** Reel only: also write a script to read aloud, because the draft has none. */
  script: z.boolean(),
  /** Reel only: write what a voice says over each scene. That text is the script, so the two are never asked together. */
  voice: z.boolean(),
  /** The text now in the render form, which the run replaces. Null when the form is empty. */
  current: z.strictObject({
    topic: z.string().max(MAX_RENDER_TOPIC_LENGTH),
    panels: z.array(z.strictObject({
      headline: z.string().max(MAX_RENDER_HEADLINE_LENGTH), body: z.string().max(MAX_RENDER_BODY_LENGTH),
      spoken: z.string().max(MAX_SPOKEN_LENGTH).optional()
    })).max(MAX_RENDER_PANELS.carousel)
  }).nullable()
}).refine(({ brief, ideaId, slotId }) => Boolean(brief || ideaId || slotId),
  { path: ['brief'], message: 'A draft, linked idea or planned post is required' })
  .refine(({ format, script }) => !script || format === 'reel', { path: ['script'], message: 'Only a Reel has a script' })
  .refine(({ format, script, voice }) => !voice || (format === 'reel' && !script), { path: ['voice'], message: 'Only a Reel without a separate script has a voice' })
export type GenerateScenesRequest = z.infer<typeof generateScenesRequest>

/** `script` is null, and the panels have no `spoken`, unless the request asked for them. */
export type GeneratedScenes = { topic: string; panels: ScenePanel[]; script: string | null }
export type GenerateScenesResult =
  | { status: 'completed'; scenes: GeneratedScenes } & RunCost
  | { status: Exclude<GenerateFieldsResult['status'], 'completed' | 'image_too_large'> } & RunCost
