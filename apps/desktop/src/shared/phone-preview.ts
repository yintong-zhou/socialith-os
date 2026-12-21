import type { ContentFormat, StudioAsset, StudioError } from './studio'

export type PhonePreviewIssue = 'noFormat' | 'noMedia' | Extract<StudioError, 'assetMissing' | 'mediaForImage' | 'mediaForCarousel' | 'mediaForReel'>
export type PhonePreviewLayout = {
  /** Feed post (4:5) for image and carousel, full-screen 9:16 for Reels, null without a format. */
  kind: 'feed' | 'reel' | null
  /** Media that can be shown for the format, in draft order. */
  media: StudioAsset[]
  /** Why the preview is incomplete; null when it matches the export rules. */
  issue: PhonePreviewIssue | null
}

// Mirrors the export rules in main/services/studio.ts: image 1 non-video, Reel 1 MP4, carousel 2–20.
export function phonePreviewLayout(
  format: ContentFormat | null, assetIds: readonly string[], library: readonly StudioAsset[]
): PhonePreviewLayout {
  if (format === null) return { kind: null, media: [], issue: 'noFormat' }
  const kind = format === 'reel' ? 'reel' : 'feed'
  if (assetIds.length === 0) return { kind, media: [], issue: 'noMedia' }
  const attached = assetIds.flatMap((id) => library.filter((asset) => asset.id === id))
  const missing = attached.length < assetIds.length
  if (format === 'carousel') {
    return { kind, media: attached, issue: missing ? 'assetMissing' : attached.length < 2 ? 'mediaForCarousel' : null }
  }
  const fits = format === 'reel'
    ? (asset: StudioAsset) => asset.mime === 'video/mp4'
    : (asset: StudioAsset) => !asset.mime.startsWith('video/')
  const media = attached.slice(0, 1).filter(fits)
  const valid = attached.length === 1 && media.length === 1
  return { kind, media, issue: missing ? 'assetMissing' : valid ? null : format === 'reel' ? 'mediaForReel' : 'mediaForImage' }
}
