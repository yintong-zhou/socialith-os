import { z } from 'zod'
import type { AgentTurnStatus } from './agent'
import { codexEffort, codexModelId } from './content-fields'
import { CONTENT_FORMATS, studioId, type StudioAsset } from './studio'

export const MAX_IMAGE_PROMPT_LENGTH = 4000

/** An image made or changed with AI (YIN-76, ADR 0011). It has no provider: only Codex makes images, on the operator's plan. */
export const generateImageRequest = z.strictObject({
  model: codexModelId,
  effort: codexEffort.optional(),
  /** What the operator wrote. Nothing else of the draft is sent, apart from its format. */
  prompt: z.string().trim().min(1).max(MAX_IMAGE_PROMPT_LENGTH),
  format: z.enum(CONTENT_FORMATS).nullable(),
  /** The workspace image to change, which stays as it is. Null makes a new one. */
  sourceId: studioId.nullable()
})
export type GenerateImageRequest = z.infer<typeof generateImageRequest>

/** `completed` means that the image is in the asset library, not in the draft. */
export type GenerateImageResult =
  | { status: 'completed'; asset: StudioAsset }
  | { status: Exclude<AgentTurnStatus, 'completed'> | 'invalid_result' | 'image_too_large' }

/** How an AI image was made. Stored with it and written in the export package. */
export type AiImage = {
  provider: 'codex'
  model: string
  prompt: string
  source: { assetId: string; sha256: string } | null
  /** False when an imported image is behind it, also through other AI images: the rights of that one still count. */
  onlyAi: boolean
}
