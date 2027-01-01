import { createHash } from 'node:crypto'
import { rm, stat } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import type { ReportStep } from '../../shared/activity'
import { isBackgroundMime, MAX_BACKGROUND_BYTES, studioRenderInput, type BackgroundProvenance, type StudioRenderInput } from '../../shared/studio-render'
import { BackgroundImageError, type BackgroundImage } from '../rendering/background'
import { BrowserUnavailableError, renderLocalMedia, TemplateLayoutError } from '../rendering/local-pilot'
import { getAsset, importAssets } from '../storage/assets'
import type { Store } from '../storage/store'
import { errorDetails, logEvent } from './app-log'
import { getWorkspace } from './drafts'
import { loadReelVoice } from './reel-voice'
import { studioAsset } from './studio'
import { inspectMedia, readVerifiedStudioMedia, StudioFailure } from './studio-media'

async function loadBackground(store: Store, workspaceId: string, request: NonNullable<StudioRenderInput['background']>) {
  const asset = getAsset(store, workspaceId, request.assetId)
  if (!asset) throw new StudioFailure('assetMissing')
  const { aiImage } = asset
  // Not a slide the app made before. An image that started from an imported one needs the rights of that one.
  if ((asset.origin !== 'imported' && !aiImage) || !isBackgroundMime(asset.mime) || (request.rights.type === 'generated' && !aiImage?.onlyAi)) {
    throw new StudioFailure('renderBackgroundInvalid')
  }
  const { bytes, mime } = await readVerifiedStudioMedia(store, asset, MAX_BACKGROUND_BYTES, 'renderBackgroundTooLarge')
  if (mime !== asset.mime) throw new StudioFailure('renderBackgroundInvalid')
  const provenance: BackgroundProvenance = {
    sourceAssetId: asset.id, sourceSha256: asset.sha256, sourceName: studioAsset(asset).originalName, rights: request.rights,
    ...(aiImage && { ai: true as const })
  }
  const fingerprint = createHash('sha256').update(JSON.stringify(provenance)).digest('hex')
  const image: BackgroundImage = { bytes, mime, fingerprint: `socialith-background-v1:${fingerprint}` }
  return { image, provenance }
}

export function createStudioRenderer(store: Store, ffmpegPath: string | undefined) {
  let busy = false
  return async (workspaceId: string, request: StudioRenderInput, report?: ReportStep, signal?: AbortSignal) => {
    if (busy) throw new StudioFailure('renderBusy')
    getWorkspace(store, workspaceId)
    const connection = store.client
    busy = true
    try {
      signal?.throwIfAborted()
      const input = studioRenderInput.parse(request)
      if (input.format === 'reel' && (!ffmpegPath || !isAbsolute(ffmpegPath) ||
          !(await stat(ffmpegPath).catch(() => undefined))?.isFile())) throw new StudioFailure('renderEncoderUnavailable')
      const background = input.background && await loadBackground(store, workspaceId, input.background)
      const voice = input.format === 'reel' && input.voiceAssetId
        ? await loadReelVoice(store, workspaceId, input.voiceAssetId, input.panels.length) : undefined
      signal?.throwIfAborted()
      const { directory, files } = await renderLocalMedia({
        input, ffmpegPath, outputParent: join(store.dataDir, 'tmp'), background: background?.image, voice: voice?.audio, report, signal })
      try {
        if (connection !== store.client || !connection.isOpen) throw new StudioFailure('renderFailed')
        report?.('saving')
        signal?.throwIfAborted()
        // Once the batch starts, let its transaction finish even if the operator cancels.
        const generated = await importAssets(store, workspaceId, files.map((path) => ({
          sourcePath: path,
          input: async (stagedPath) => {
            const { mime } = await inspectMedia(stagedPath)
            if (mime !== (input.format === 'reel' ? 'video/mp4' : 'image/jpeg')) throw new StudioFailure('unsupportedMedia')
            return { mime, origin: 'generated', originalName: basename(path), backgroundProvenance: background?.provenance, voice: voice?.source }
          }
        })))
        return generated.map(studioAsset)
      } finally {
        await rm(directory, { recursive: true, force: true }).catch((error: unknown) => {
          console.warn('Could not clean up temporary render files')
          logEvent({ level: 'warning', source: 'rendering', event: 'render_cleanup_failed', ...errorDetails(error) })
        })
      }
    } catch (error) {
      if (signal?.aborted) throw new StudioFailure('renderCancelled')
      if (error instanceof StudioFailure) throw error
      if (error instanceof BackgroundImageError) throw new StudioFailure(error.code)
      if (error instanceof TemplateLayoutError) throw new StudioFailure('renderTextOverflow')
      logEvent({ level: 'error', source: 'rendering', event: 'render_failed', ...errorDetails(error) })
      if (error instanceof BrowserUnavailableError) throw new StudioFailure('renderBrowserUnavailable')
      throw new StudioFailure('renderFailed')
    } finally {
      busy = false
    }
  }
}
