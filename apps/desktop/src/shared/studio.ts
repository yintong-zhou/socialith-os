import { z } from 'zod'
import type { SocialAccount } from './accounts'
import type { AiImage } from './image-generation'
import type { PlanSlot } from './plan'
import type { ResearchReference } from './research'
import type { BackgroundProvenance } from './studio-render'

export const MAX_CAPTION_LENGTH = 2200
export const MAX_SCRIPT_LENGTH = 20_000
export const MAX_DRAFT_ASSETS = 20
export const CONTENT_FORMATS = ['image', 'carousel', 'reel'] as const
export type ContentFormat = typeof CONTENT_FORMATS[number]
/** Only platforms with a working workflow, and the formats each one supports. */
export const PLATFORMS = ['instagram'] as const
export type Platform = typeof PLATFORMS[number]
export const PLATFORM_FORMATS: Record<Platform, readonly ContentFormat[]> = { instagram: CONTENT_FORMATS }

export const studioId = z.uuid()
export const workspaceName = z.string().trim().min(1).max(80)
export const captionInput = z.string().max(MAX_CAPTION_LENGTH)
export const assetIdsInput = z.array(studioId).max(MAX_DRAFT_ASSETS)
  .refine((ids) => new Set(ids).size === ids.length, 'Asset IDs must be unique')
export const templateName = z.string().trim().min(1).max(80)

const textFields = {
  caption: captionInput,
  script: z.string().max(MAX_SCRIPT_LENGTH),
  format: z.enum(CONTENT_FORMATS).nullable()
}

export const studioDraftFields = z.strictObject({ platform: z.enum(PLATFORMS), ...textFields, assetIds: assetIdsInput })
export const saveTemplateInput = z.strictObject({ name: templateName, ...textFields })
export type DraftFields = z.infer<typeof studioDraftFields>
export type TemplateInput = z.infer<typeof saveTemplateInput>
export type StudioTemplate = TemplateInput & { id: string }

export type StudioWorkspace = { id: string; name: string; accounts: SocialAccount[] }
export type StudioVersion = DraftFields & {
  id: string
  number: number
  createdAt: string
  mediaProvenance?: Record<string, BackgroundProvenance>
}
export type StudioDraft = {
  id: string
  workspaceId: string
  createdAt: string
  archivedAt: string | null
  version: StudioVersion
}
export type StudioAsset = {
  id: string
  originalName: string | null
  mime: string
  size: number
  origin: 'imported' | 'generated'
  /** Name of the ElevenLabs voice in this Reel. Absent without one. */
  syntheticVoice?: string
  /** Set on an image made with AI. */
  aiImage?: Pick<AiImage, 'prompt' | 'onlyAi'>
  /** Slides or a Reel over an image made with AI. */
  aiBackground?: true
}
export type StudioLibrary = {
  drafts: StudioDraft[]
  draftIdeas: Record<string, ResearchReference>
  /** The plan slot each draft fills, if any. */
  draftSlots: Record<string, PlanSlot>
  assets: StudioAsset[]
  templates: StudioTemplate[]
}
export type StudioError =
  | 'workspaceMissing' | 'draftMissing' | 'draftArchived' | 'draftChanged' | 'assetMissing'
  | 'unsupportedMedia' | 'previewUnavailable' | 'previewTooLarge' | 'formatRequired' | 'captionRequired'
  | 'mediaForImage' | 'mediaForCarousel' | 'mediaForReel' | 'templateExists'
  | 'renderBusy' | 'renderBrowserUnavailable' | 'renderEncoderUnavailable' | 'renderTextOverflow' | 'renderFailed' | 'renderCancelled'
  | 'renderBackgroundInvalid' | 'renderBackgroundTooLarge' | 'renderVoiceInvalid'
  | 'operationFailed' | 'invalidPlannedTime' | 'reviewChanged' | 'approvalRequired' | 'ideaMissing'
  | 'publicationMissing' | 'publicationHasMetrics' | 'permalinkInvalid' | 'permalinkTaken' | 'publishedTimeInvalid'
  | 'snapshotOutsideWindow' | 'snapshotStillOpen'
  | 'slotMissing' | 'slotUnavailable' | 'slotHasDraft' | 'slotOutsideBrief'
  | 'workspaceNameTaken' | 'workspaceInUse' | 'accountExists' | 'accountMissing' | 'accountRequired'
export type StudioResult<T> = { ok: true; value: T } | { ok: false; error: StudioError }
export type MediaPreview = { mime: string; bytes: Uint8Array<ArrayBuffer> }
