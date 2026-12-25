import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openStore, type Store } from '../storage/store'
import { ensureWorkspace } from './drafts'
import { importStudioAsset } from './studio-media'

const photo = { size: { width: 4000, height: 3000 }, empty: false }
const resize = vi.fn()
const decode = vi.fn()
vi.mock('electron', () => ({ nativeImage: { createFromBuffer: () => {
  decode()
  const image = {
    isEmpty: () => photo.empty, getSize: () => photo.size, toJPEG: () => Buffer.from('jpeg'),
    resize: (options: object) => { resize(options); return image }
  }
  return image
} } }))
const { quarterTurns, readPostImages } = await import('./post-images')

const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=', 'base64')
const video = Buffer.concat([Buffer.from([0, 0, 0, 16]), Buffer.from('ftypisom'), Buffer.alloc(12)])
let directory: string
let store: Store

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'socialith-post-images-'))
  store = openStore(join(directory, 'store'), join(import.meta.dirname, '../../../drizzle'))
  resize.mockClear()
  decode.mockClear()
  Object.assign(photo, { size: { width: 4000, height: 3000 }, empty: false })
})
afterEach(() => {
  store.close()
  rmSync(directory, { recursive: true, force: true })
})

async function add(workspaceId: string, name: string, bytes: Buffer): Promise<string> {
  const path = join(directory, name)
  writeFileSync(path, bytes)
  return (await importStudioAsset(store, workspaceId, path)).id
}

it('sends a smaller JPEG copy, never a larger one', async () => {
  const { id } = ensureWorkspace(store, 'Studio')
  const asset = await add(id, 'a.png', pixel)
  expect(await readPostImages(store, id, [asset])).toEqual([{ mime: 'image/jpeg', base64: Buffer.from('jpeg').toString('base64') }])
  expect(resize).toHaveBeenCalledWith({ width: 1568, height: 1176, quality: 'good' })
  resize.mockClear()
  photo.size = { width: 800, height: 600 }
  await readPostImages(store, id, [asset])
  expect(resize).not.toHaveBeenCalled()
})

it('reads how a photo must be turned, in both byte orders', () => {
  const jpeg = (orientation: number, little: boolean) => {
    const tiff = Buffer.alloc(26)
    tiff.write(little ? 'II' : 'MM', 'latin1')
    const short = (value: number, at: number) => little ? tiff.writeUInt16LE(value, at) : tiff.writeUInt16BE(value, at)
    if (little) tiff.writeUInt32LE(8, 4)
    else tiff.writeUInt32BE(8, 4)
    short(1, 8); short(0x0112, 10); short(orientation, 18)
    const head = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xe1, 0, tiff.length + 8])
    return Buffer.concat([head, Buffer.from('Exif\0\0', 'latin1'), tiff, Buffer.from([0xff, 0xda])])
  }
  for (const little of [true, false]) expect([1, 3, 6, 8, 9].map((value) => quarterTurns(jpeg(value, little)))).toEqual([0, 2, 1, 3, 0])
  expect(quarterTurns(jpeg(6, true).subarray(0, 24))).toBe(0)
  expect(quarterTurns(pixel)).toBe(0)
})

it('checks the size in the header before decoding', async () => {
  const { id } = ensureWorkspace(store, 'Studio')
  const png = (width: number, height: number) => { const file = Buffer.from(pixel); file.writeUInt32BE(width, 16); file.writeUInt32BE(height, 20); return file }
  const jpeg = (width: number, height: number) => {
    const frame = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 0, 0, 0, 0, 1, 0xff, 0xd9])
    frame.writeUInt16BE(height, 7); frame.writeUInt16BE(width, 9)
    return frame
  }
  for (const [name, file] of [['a.png', png(100_000, 100_000)], ['a.jpg', jpeg(65_535, 65_535)]] as const) {
    await expect(readPostImages(store, id, [await add(id, name, file)])).rejects.toMatchObject({ code: 'previewTooLarge' })
  }
  await expect(readPostImages(store, id, [await add(id, 'b.jpg', jpeg(0, 0))])).rejects.toMatchObject({ code: 'unsupportedMedia' })
  expect(decode).not.toHaveBeenCalled()
  // 48 and 64 megapixel phone photos.
  await readPostImages(store, id, [await add(id, 'c.jpg', jpeg(8064, 6048)), await add(id, 'd.jpg', jpeg(9248, 6936))])
  expect(decode).toHaveBeenCalledTimes(2)
})

it('refuses an image of another workspace, a video and a file that does not decode', async () => {
  const { id } = ensureWorkspace(store, 'Studio')
  const { id: other } = ensureWorkspace(store, 'Other')
  const asset = await add(id, 'a.png', pixel)
  await expect(readPostImages(store, other, [asset])).rejects.toMatchObject({ code: 'assetMissing' })
  await expect(readPostImages(store, id, [await add(id, 'v.mp4', video)])).rejects.toMatchObject({ code: 'unsupportedMedia' })
  photo.empty = true
  await expect(readPostImages(store, id, [asset])).rejects.toMatchObject({ code: 'unsupportedMedia' })
})
