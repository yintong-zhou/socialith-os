import { createHash } from 'node:crypto'
import { open } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import type { MediaPreview, StudioError } from '../../shared/studio'
import { assetPath, getAsset, importAsset } from '../storage/assets'
import type { Store } from '../storage/store'
import { getWorkspace } from './drafts'

export class StudioFailure extends Error {
  constructor(readonly code: StudioError) {
    super(code)
  }
}

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const PNG_END = Buffer.from([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130])
const MP4_BRAND = /^(isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|dash)$/
const PREVIEW_LIMIT = 32 * 1024 * 1024

const mediaTypes = {
  jpg: { mime: 'image/jpeg', extensions: ['.jpg', '.jpeg'] },
  png: { mime: 'image/png', extensions: ['.png'] },
  mp4: { mime: 'video/mp4', extensions: ['.mp4'] }
} as const

export async function inspectMedia(path: string) {
  const file = await open(path, 'r')
  try {
    const { size } = await file.stat()
    const head = Buffer.alloc(Math.min(size, 4096))
    const tail = Buffer.alloc(12)
    if (size >= 12) {
      await file.read(head, 0, head.length, 0)
      await file.read(tail, 0, tail.length, size - tail.length)
      if (head.subarray(0, 3).equals(Buffer.from([255, 216, 255])) && tail.readUInt16BE(10) === 0xffd9) {
        return { ...mediaTypes.jpg, extension: 'jpg', size }
      }
      if (size >= 45 && head.subarray(0, 8).equals(PNG) && head.toString('ascii', 12, 16) === 'IHDR' &&
          head.readUInt32BE(8) === 13 && head.readUInt32BE(16) > 0 && head.readUInt32BE(20) > 0 && tail.equals(PNG_END)) {
        return { ...mediaTypes.png, extension: 'png', size }
      }
      const boxSize = head.readUInt32BE(0)
      if (size >= 24 && boxSize >= 16 && boxSize <= Math.min(head.length, size - 8) &&
          head.toString('ascii', 4, 8) === 'ftyp' && MP4_BRAND.test(head.toString('ascii', 8, 12))) {
        return { ...mediaTypes.mp4, extension: 'mp4', size }
      }
    }
    throw new StudioFailure('unsupportedMedia')
  } finally {
    await file.close()
  }
}

export async function importStudioAsset(store: Store, workspaceId: string, path: string) {
  getWorkspace(store, workspaceId)
  const originalName = basename(path)
  return importAsset(store, workspaceId, path, async (stagedPath) => {
    const detected = await inspectMedia(stagedPath)
    if (!(detected.extensions as readonly string[]).includes(extname(originalName).toLowerCase())) {
      throw new StudioFailure('unsupportedMedia')
    }
    return { mime: detected.mime, origin: 'imported', originalName }
  })
}

export async function readVerifiedStudioMedia(
  store: Store, asset: NonNullable<ReturnType<typeof getAsset>>, byteLimit: number, sizeError: StudioError
): Promise<MediaPreview> {
  const path = assetPath(store, asset.workspaceId, asset.sha256)
  const media = await inspectMedia(path)
  if (media.size > byteLimit) throw new StudioFailure(sizeError)

  const file = await open(path, 'r')
  try {
    const bytes = new Uint8Array(media.size)
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0)
    if (bytesRead !== bytes.length || bytes.length !== asset.size || createHash('sha256').update(bytes).digest('hex') !== asset.sha256) {
      throw new StudioFailure('assetMissing')
    }
    return { bytes, mime: media.mime }
  } finally {
    await file.close()
  }
}

export async function readStudioPreview(store: Store, workspaceId: string, assetId: string): Promise<MediaPreview> {
  const asset = getAsset(store, workspaceId, assetId)
  if (!asset) throw new StudioFailure('assetMissing')
  return readVerifiedStudioMedia(store, asset, PREVIEW_LIMIT, 'previewTooLarge')
}
