import type { Page } from 'playwright'
import type { BackgroundMime } from '../../shared/studio-render'

export type BackgroundImage = { bytes: Uint8Array<ArrayBuffer>; mime: BackgroundMime; fingerprint: string }

type BrowserBitmap = { width: number; height: number; close(): void }
type BrowserCanvas = {
  width: number
  height: number
  getContext(kind: '2d'): { drawImage(bitmap: BrowserBitmap, x: number, y: number, width: number, height: number): void } | null
  toDataURL(type: 'image/png'): string
}
type BrowserImageGlobals = {
  createImageBitmap(blob: Blob): Promise<BrowserBitmap>
  document: { createElement(tag: 'canvas'): BrowserCanvas }
}

export class BackgroundImageError extends Error {
  constructor(readonly code: 'renderBackgroundInvalid' | 'renderBackgroundTooLarge') {
    super(code)
  }
}

function jpegDimensions(header: DataView): [number, number] | undefined {
  let offset = 2
  while (offset + 3 < header.byteLength && header.getUint8(offset++) === 0xff) {
    while (offset < header.byteLength && header.getUint8(offset) === 0xff) offset++
    if (offset + 2 >= header.byteLength) return
    const marker = header.getUint8(offset++)
    if (marker === 0xda || marker === 0xd9) return
    const length = header.getUint16(offset)
    if (length < 2 || offset + length > header.byteLength) return
    // JPEG start-of-frame markers carry dimensions. C4, C8 and CC specify other segments.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (length < 8) return
      return [header.getUint16(offset + 5), header.getUint16(offset + 3)]
    }
    offset += length
  }
}

/** Width and height from the header of a PNG or JPEG, without decoding it. Zeros when the header has none. */
export function headerDimensions({ bytes, mime }: { bytes: Uint8Array; mime: string }): [number, number] {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return (mime === 'image/png' ? [header.getUint32(16), header.getUint32(20)] : jpegDimensions(header)) ?? [0, 0]
}

export function checkBackgroundDimensions(image: BackgroundImage): void {
  const [width, height] = headerDimensions(image)
  if (!width || !height) throw new BackgroundImageError('renderBackgroundInvalid')
  if (width > 8192 || height > 8192 || width * height > 24_000_000) {
    throw new BackgroundImageError('renderBackgroundTooLarge')
  }
}

/** Decode only in Chromium, then flatten a centered crop at output size. */
export async function rasterizeBackground(page: Page, image: BackgroundImage, width: number, height: number): Promise<string> {
  await page.setContent('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'">')
  const result = await page.evaluate(async ({ base64, mime, width, height }) => {
    // Playwright runs this callback in Chromium. The main process uses Node's type libraries.
    const browser = globalThis as typeof globalThis & BrowserImageGlobals
    let bitmap: BrowserBitmap
    try {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      bitmap = await browser.createImageBitmap(new Blob([bytes], { type: mime }))
    } catch {
      return null
    }
    try {
      const canvas = browser.document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) return null
      const cover = Math.max(width / bitmap.width, height / bitmap.height)
      const scaledWidth = bitmap.width * cover
      const scaledHeight = bitmap.height * cover
      context.drawImage(bitmap, (width - scaledWidth) / 2, (height - scaledHeight) / 2, scaledWidth, scaledHeight)
      return canvas.toDataURL('image/png')
    } finally {
      bitmap.close()
    }
  }, { base64: Buffer.from(image.bytes).toString('base64'), mime: image.mime, width, height })
  if (!result || !/^data:image\/png;base64,[a-z0-9+/]+=*$/i.test(result)) {
    throw new BackgroundImageError('renderBackgroundInvalid')
  }
  return result
}

/** Add an opaque provenance fingerprint so equal-looking JPEGs with different declarations stay distinct. */
export function markJpeg(bytes: Buffer, fingerprint: string): Buffer {
  const comment = Buffer.from(fingerprint, 'ascii')
  const header = Buffer.alloc(4)
  header.writeUInt16BE(0xfffe)
  header.writeUInt16BE(comment.length + 2, 2)
  // Keep the encoder's leading JFIF marker directly after the start of image.
  const offset = bytes.readUInt16BE(2) === 0xffe0 ? 4 + bytes.readUInt16BE(4) : 2
  return Buffer.concat([bytes.subarray(0, offset), header, comment, bytes.subarray(offset)])
}
