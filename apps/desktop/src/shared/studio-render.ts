import { z } from 'zod'

export const MAX_RENDER_TOPIC_LENGTH = 32
export const MAX_RENDER_HEADLINE_LENGTH = 64
export const MAX_RENDER_BODY_LENGTH = 160
export const MIN_RENDER_PANELS = 2
export const MAX_RENDER_PANELS = { reel: 4, carousel: 8 } as const

const topic = z.string().trim().min(1).max(MAX_RENDER_TOPIC_LENGTH)
const panel = z.strictObject({
  headline: z.string().trim().min(1).max(MAX_RENDER_HEADLINE_LENGTH),
  body: z.string().trim().min(1).max(MAX_RENDER_BODY_LENGTH)
})

export const studioRenderInput = z.discriminatedUnion('format', [
  z.strictObject({ format: z.literal('carousel'), topic, panels: z.array(panel).min(MIN_RENDER_PANELS).max(MAX_RENDER_PANELS.carousel) }),
  z.strictObject({ format: z.literal('reel'), topic, panels: z.array(panel).min(MIN_RENDER_PANELS).max(MAX_RENDER_PANELS.reel) })
])

export type StudioRenderInput = z.infer<typeof studioRenderInput>
export type RenderPanel = z.infer<typeof panel>
