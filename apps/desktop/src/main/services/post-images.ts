import { nativeImage, type NativeImage } from 'electron'
import type { PromptImage } from '../agents/sessions'
import { headerDimensions } from '../rendering/background'
import { getAsset } from '../storage/assets'
import type { Store } from '../storage/store'
import { readVerifiedStudioMedia, StudioFailure } from './studio-media'

const MAX_SOURCE_BYTES = 32 * 1024 * 1024
/** Decoding takes four bytes per pixel in the main process: at most 256 MiB. Leaves room for 48 and 64 megapixel phone photos. */
const MAX_SOURCE_PIXELS = 64 * 1024 * 1024
/** Enough to read a scene and its text. */
const MAX_SIDE = 1568

/** Quarter turns clockwise that show a JPEG upright, from its EXIF orientation. Phones save portrait photos on their side. */
export function quarterTurns(file: Uint8Array): number {
  const bytes = Buffer.from(file.buffer, file.byteOffset, file.byteLength)
  try {
    if (bytes.readUInt16BE(0) !== 0xffd8) return 0
    for (let at = 2; bytes[at] === 0xff && bytes[at + 1] !== 0xda; at += 2 + bytes.readUInt16BE(at + 2)) {
      if (bytes[at + 1] !== 0xe1 || bytes.toString('latin1', at + 4, at + 10) !== 'Exif\0\0') continue
      const tiff = at + 10
      const little = bytes.toString('latin1', tiff, tiff + 2) === 'II'
      const short = (offset: number) => little ? bytes.readUInt16LE(offset) : bytes.readUInt16BE(offset)
      const directory = tiff + (little ? bytes.readUInt32LE(tiff + 4) : bytes.readUInt32BE(tiff + 4))
      for (let entry = directory + 2, left = short(directory); left > 0; entry += 12, left--) {
        // ponytail: the mirrored orientations (2, 4, 5, 7) stay as they are; cameras do not write them.
        if (short(entry) === 0x0112) return { 6: 1, 3: 2, 8: 3 }[short(entry + 8)] ?? 0
      }
      return 0
    }
  } catch { /* Damaged metadata: leave the image as it is. */ }
  return 0
}

/** nativeImage ignores the EXIF orientation and cannot rotate. */
function rotate(image: NativeImage, turns: number): NativeImage {
  const { width, height } = image.getSize()
  // A copy, because the pixels must start on a multiple of four bytes.
  const source = new Uint32Array(new Uint8Array(image.toBitmap()).buffer)
  const target = new Uint32Array(source.length)
  const [columns, rows] = turns === 2 ? [width, height] : [height, width]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [column, row] = turns === 1 ? [height - 1 - y, x] : turns === 2 ? [width - 1 - x, height - 1 - y] : [y, width - 1 - x]
      target[row * columns + column] = source[y * width + x]!
    }
  }
  return nativeImage.createFromBitmap(Buffer.from(target.buffer), { width: columns, height: rows })
}

/** A smaller, upright JPEG copy. Encoding it again also leaves out the metadata of the file, such as where a photo was taken. */
function shrink(bytes: Uint8Array): Buffer {
  const image = nativeImage.createFromBuffer(Buffer.from(bytes))
  if (image.isEmpty()) throw new StudioFailure('unsupportedMedia')
  const { width, height } = image.getSize()
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  const side = (length: number) => Math.max(1, Math.round(length * scale))
  const smaller = scale < 1 ? image.resize({ width: side(width), height: side(height), quality: 'good' }) : image
  const turns = quarterTurns(bytes)
  return (turns ? rotate(smaller, turns) : smaller).toJPEG(80)
}

/** The images of a draft for one AI run, in the order of the post. Only assets of this workspace, and no videos. */
export async function readPostImages(store: Store, workspaceId: string, assetIds: readonly string[]): Promise<PromptImage[]> {
  const images: PromptImage[] = []
  // One at a time: decoded photos are large.
  for (const id of assetIds) {
    const asset = getAsset(store, workspaceId, id)
    if (!asset) throw new StudioFailure('assetMissing')
    if (!asset.mime.startsWith('image/')) throw new StudioFailure('unsupportedMedia')
    const media = await readVerifiedStudioMedia(store, asset, MAX_SOURCE_BYTES, 'previewTooLarge')
    // Before decoding: a small file can declare a huge image.
    const [width, height] = headerDimensions(media)
    if (!width || !height) throw new StudioFailure('unsupportedMedia')
    if (width * height > MAX_SOURCE_PIXELS) throw new StudioFailure('previewTooLarge')
    images.push({ mime: 'image/jpeg', base64: shrink(media.bytes).toString('base64') })
  }
  return images
}
