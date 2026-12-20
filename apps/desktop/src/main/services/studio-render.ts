import { rm, stat } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import type { StudioRenderInput } from '../../shared/studio-render'
import { BrowserUnavailableError, renderLocalMedia, TemplateLayoutError } from '../rendering/local-pilot'
import { importAssets } from '../storage/assets'
import type { Store } from '../storage/store'
import { getWorkspace } from './drafts'
import { studioAsset } from './studio'
import { inspectMedia, StudioFailure } from './studio-media'

export function createStudioRenderer(store: Store, ffmpegPath: string | undefined) {
  let busy = false
  return async (workspaceId: string, input: StudioRenderInput) => {
    if (busy) throw new StudioFailure('renderBusy')
    getWorkspace(store, workspaceId)
    const connection = store.client
    busy = true
    try {
      if (input.format === 'reel' && (!ffmpegPath || !isAbsolute(ffmpegPath) ||
          !(await stat(ffmpegPath).catch(() => undefined))?.isFile())) throw new StudioFailure('renderEncoderUnavailable')
      const { directory, files } = await renderLocalMedia({ input, ffmpegPath, outputParent: join(store.dataDir, 'tmp') })
      try {
        if (connection !== store.client || !connection.isOpen) throw new StudioFailure('renderFailed')
        const generated = await importAssets(store, workspaceId, files.map((path) => ({
          sourcePath: path,
          input: async (stagedPath) => {
            const { mime } = await inspectMedia(stagedPath)
            if (mime !== (input.format === 'reel' ? 'video/mp4' : 'image/jpeg')) throw new StudioFailure('unsupportedMedia')
            return { mime, origin: 'generated', originalName: basename(path) }
          }
        })))
        return generated.map(studioAsset)
      } finally {
        await rm(directory, { recursive: true, force: true }).catch(() => {
          console.warn('Could not clean up temporary render files')
        })
      }
    } catch (error) {
      if (error instanceof StudioFailure) throw error
      if (error instanceof BrowserUnavailableError) throw new StudioFailure('renderBrowserUnavailable')
      if (error instanceof TemplateLayoutError) throw new StudioFailure('renderTextOverflow')
      throw new StudioFailure('renderFailed')
    } finally {
      busy = false
    }
  }
}
