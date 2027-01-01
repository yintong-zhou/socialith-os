import { z } from 'zod'

export const MAX_RENDER_TOPIC_LENGTH = 32
export const MAX_RENDER_HEADLINE_LENGTH = 64
export const MAX_RENDER_BODY_LENGTH = 160
export const MIN_RENDER_PANELS = 2
export const MAX_RENDER_PANELS = { reel: 4, carousel: 8 } as const
export const RENDER_TEMPLATES = ['editorial', 'checklist', 'spotlight', 'split', 'quote'] as const
export type RenderTemplate = (typeof RENDER_TEMPLATES)[number]
export const DEFAULT_RENDER_TEMPLATE: RenderTemplate = 'editorial'
export const MAX_BACKGROUND_BYTES = 8 * 1024 * 1024
export const MAX_LICENSE_REFERENCE_LENGTH = 1000
export const BACKGROUND_MIME_TYPES = ['image/jpeg', 'image/png'] as const
export type BackgroundMime = (typeof BACKGROUND_MIME_TYPES)[number]

export function isBackgroundMime(mime: string): mime is BackgroundMime {
  return BACKGROUND_MIME_TYPES.some((candidate) => candidate === mime)
}

const rights = z.discriminatedUnion('type', [
  /** Only for an image made with AI without an imported image behind it. */
  z.strictObject({ type: z.literal('generated') }),
  z.strictObject({ type: z.literal('owned') }),
  z.strictObject({ type: z.literal('licensed'), reference: z.string().trim().min(1).max(MAX_LICENSE_REFERENCE_LENGTH) })
])
export type BackgroundRights = z.infer<typeof rights>
export type BackgroundProvenance = {
  sourceAssetId: string
  sourceSha256: string
  sourceName: string | null
  rights: BackgroundRights
  /** The background was made with AI, whatever the operator declares about its rights. */
  ai?: true
}

const topic = z.string().trim().min(1).max(MAX_RENDER_TOPIC_LENGTH)
const template = z.enum(RENDER_TEMPLATES).optional()
const background = z.strictObject({ assetId: z.uuid(), rights }).optional()
const panel = z.strictObject({
  headline: z.string().trim().min(1).max(MAX_RENDER_HEADLINE_LENGTH),
  body: z.string().trim().min(1).max(MAX_RENDER_BODY_LENGTH)
})

export const studioRenderInput = z.discriminatedUnion('format', [
  z.strictObject({ format: z.literal('carousel'), template, background, topic, panels: z.array(panel).min(MIN_RENDER_PANELS).max(MAX_RENDER_PANELS.carousel) }),
  z.strictObject({
    format: z.literal('reel'), template, background, topic,
    /** Recording to put in the Reel (YIN-81). Silent without one. */
    voiceAssetId: z.uuid().optional(),
    panels: z.array(panel).min(MIN_RENDER_PANELS).max(MAX_RENDER_PANELS.reel)
  })
])

export type StudioRenderInput = z.infer<typeof studioRenderInput>
export type RenderPanel = z.infer<typeof panel>
