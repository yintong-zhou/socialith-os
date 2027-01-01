import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { StudioRenderInput } from '../../shared/studio-render'
import { BrowserUnavailableError, renderLocalMedia } from '../rendering/local-pilot'
import * as assetStorage from '../storage/assets'
import { openStore, type Store } from '../storage/store'
import { logEvent } from './app-log'
import { createDraft, ensureWorkspace } from './drafts'
import { saveAiImage } from './image-generation'
import { saveRecording } from './reel-voice'
import { exportStudioPackage, prepareStudioPackage } from './studio'
import { importStudioAsset } from './studio-media'
import { createStudioRenderer } from './studio-render'

vi.mock('../rendering/local-pilot', async (original) => ({
  ...await original<typeof import('../rendering/local-pilot')>(), renderLocalMedia: vi.fn()
}))
vi.mock('./app-log', async (original) => ({ ...await original<typeof import('./app-log')>(), logEvent: vi.fn() }))

const input: StudioRenderInput = {
  format: 'carousel', topic: 'Synthetic render', panels: [
    { headline: 'First', body: 'First slide' }, { headline: 'Second', body: 'Second slide' }
  ]
}
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=', 'base64')
const importBatch = assetStorage.importAssets
let directory: string
let store: Store
let workspaceId: string
let staging: string

async function staged() {
  staging = await mkdtemp(join(directory, 'render-'))
  const files = [join(staging, 'slide-01.jpg'), join(staging, 'slide-02.jpg')]
  for (const [index, path] of files.entries()) {
    await writeFile(path, Buffer.from([255, 216, 255, index, 0, 0, 0, 0, 0, 0, 255, 217]))
  }
  return { directory: staging, files }
}

beforeEach(() => {
  vi.clearAllMocks()
  directory = mkdtempSync(join(tmpdir(), 'socialith-render-service-'))
  store = openStore(join(directory, 'store'), join(import.meta.dirname, '../../../drizzle'))
  workspaceId = ensureWorkspace(store, 'Synthetic workspace').id
  vi.spyOn(assetStorage, 'importAssets')
  vi.mocked(renderLocalMedia).mockReset().mockImplementation(staged)
})

afterEach(() => {
  vi.restoreAllMocks()
  store.close()
  rmSync(directory, { recursive: true, force: true })
})

it('forwards progress and the signal, then reports saving before importing the ordered batch', async () => {
  const report = vi.fn()
  const controller = new AbortController()
  vi.mocked(renderLocalMedia).mockImplementationOnce(async ({ report }) => {
    report?.('background')
    report?.('rendering', { done: 0, total: 2 })
    report?.('rendering', { done: 2, total: 2 })
    return staged()
  })
  const assets = await createStudioRenderer(store, undefined)(workspaceId, input, report, controller.signal)
  expect(renderLocalMedia).toHaveBeenCalledWith(expect.objectContaining({ report, signal: controller.signal }))
  expect(report.mock.calls).toEqual([
    ['background'], ['rendering', { done: 0, total: 2 }], ['rendering', { done: 2, total: 2 }], ['saving']
  ])
  expect(report.mock.invocationCallOrder.at(-1)).toBeLessThan(vi.mocked(assetStorage.importAssets).mock.invocationCallOrder[0] ?? 0)
  expect(assets.map(({ originalName }) => originalName)).toEqual(['slide-01.jpg', 'slide-02.jpg'])
  expect(existsSync(staging)).toBe(false)
})

it('turns an abort-caused browser error into cancellation, imports and logs nothing, and frees the slot', async () => {
  const controller = new AbortController()
  let notify = () => {}
  const started = new Promise<void>((resolve) => { notify = resolve })
  const render = createStudioRenderer(store, undefined)
  vi.mocked(renderLocalMedia).mockImplementationOnce(async ({ signal }) => {
    if (!signal) throw new Error('Expected the cancellation signal')
    notify()
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new BrowserUnavailableError('Closed'))))
  })
  const pending = render(workspaceId, input, undefined, controller.signal)
  await started
  await expect(render(workspaceId, input)).rejects.toMatchObject({ code: 'renderBusy' })
  controller.abort()
  await expect(pending).rejects.toMatchObject({ code: 'renderCancelled' })
  expect(assetStorage.importAssets).not.toHaveBeenCalled()
  expect(assetStorage.listAssets(store, workspaceId)).toEqual([])
  expect(logEvent).not.toHaveBeenCalled()
  await expect(render(workspaceId, input)).resolves.toHaveLength(2)
})

it('does no work for an already cancelled request and releases the slot', async () => {
  const render = createStudioRenderer(store, undefined)
  await expect(render(workspaceId, input, undefined, AbortSignal.abort())).rejects.toMatchObject({ code: 'renderCancelled' })
  expect(renderLocalMedia).not.toHaveBeenCalled()
  expect(logEvent).not.toHaveBeenCalled()
  await expect(render(workspaceId, input)).resolves.toHaveLength(2)
})

it.each(['rendered', 'saving'] as const)('imports nothing and removes staging when cancelled at %s', async (when) => {
  const controller = new AbortController()
  vi.mocked(renderLocalMedia).mockImplementationOnce(async () => {
    const result = await staged()
    if (when === 'rendered') controller.abort()
    return result
  })
  const report = vi.fn((step) => { if (step === 'saving' && when === 'saving') controller.abort() })
  await expect(createStudioRenderer(store, undefined)(workspaceId, input, report, controller.signal))
    .rejects.toMatchObject({ code: 'renderCancelled' })
  expect(assetStorage.importAssets).not.toHaveBeenCalled()
  expect(logEvent).not.toHaveBeenCalled()
  expect(existsSync(staging)).toBe(false)
})

it('finishes the complete batch when cancelled after the import has started', async () => {
  const controller = new AbortController()
  vi.mocked(assetStorage.importAssets).mockImplementationOnce(async (...args) => {
    controller.abort()
    return importBatch(...args)
  })
  await expect(createStudioRenderer(store, undefined)(workspaceId, input, undefined, controller.signal)).resolves.toHaveLength(2)
  expect(assetStorage.listAssets(store, workspaceId)).toHaveLength(2)
  expect(existsSync(staging)).toBe(false)
  expect(logEvent).not.toHaveBeenCalled()
})

it.each([new Error('Synthetic failure'), new DOMException('Time limit', 'TimeoutError')])('keeps a normal failure or time limit as renderFailed: %s', async (error) => {
  vi.mocked(renderLocalMedia).mockRejectedValueOnce(error)
  const render = createStudioRenderer(store, undefined)
  await expect(render(workspaceId, input, undefined, new AbortController().signal)).rejects.toMatchObject({ code: 'renderFailed' })
  expect(logEvent).toHaveBeenCalledWith(expect.objectContaining({ event: 'render_failed' }))
  expect(assetStorage.importAssets).not.toHaveBeenCalled()
  await expect(render(workspaceId, input)).resolves.toHaveLength(2)
})

it('puts a saved recording in the Reel, and the exported package names the synthetic voice', async () => {
  const texts = ['Uno.', 'Due.']
  const characters = Array.from(texts.join(' '))
  const alignment = {
    characters, character_start_times_seconds: characters.map((_, index) => index / 10), character_end_times_seconds: characters.map((_, index) => (index + 1) / 10)
  }
  const mp3 = Uint8Array.from([0xff, 0xfb, 1, 2])
  const voice = { synthetic: true, provider: 'elevenlabs', model: 'eleven_v4', voiceId: 'Voice1', voiceName: 'Ada' } as const
  const { assetId } = await saveRecording(store, workspaceId, { ...voice, texts, alignment, characterCost: '9' }, mp3)
  const reel: StudioRenderInput = { ...input, format: 'reel', voiceAssetId: assetId }
  vi.mocked(renderLocalMedia).mockImplementation(async () => {
    staging = await mkdtemp(join(directory, 'render-'))
    const path = join(staging, 'reel.mp4')
    const header = Buffer.alloc(32)
    header.writeUInt32BE(24, 0)
    header.write('ftypisom', 4, 'ascii')
    await writeFile(path, header)
    return { directory: staging, files: [path] }
  })
  const render = createStudioRenderer(store, process.execPath)
  const [asset] = await render(workspaceId, reel)
  expect(vi.mocked(renderLocalMedia).mock.calls[0]![0].voice).toEqual({ mp3, segments: [{ start: 0, end: .5 }, { start: .5, end: expect.closeTo(1.3) }] })
  expect(asset).toMatchObject({ mime: 'video/mp4', syntheticVoice: 'Ada' })

  const draft = createDraft(store, workspaceId, { format: 'reel', caption: 'Synthetic caption', assetIds: [asset!.id] })
  const { folder } = await exportStudioPackage(store, await prepareStudioPackage(store, workspaceId, draft.id, draft.version.id), directory)
  const manifest = JSON.parse(await readFile(join(directory, folder, 'manifest.json'), 'utf8')) as { media: unknown[] }
  expect(manifest.media).toEqual([expect.objectContaining({ voice: { ...voice, sourceAssetId: assetId } })])

  await expect(render(workspaceId, { ...reel, panels: [...reel.panels, reel.panels[0]!] })).rejects.toMatchObject({ code: 'renderVoiceInvalid' })
  await expect(render(ensureWorkspace(store, 'Other workspace').id, reel)).rejects.toMatchObject({ code: 'assetMissing' })
  await expect(render(workspaceId, { ...reel, voiceAssetId: asset!.id })).rejects.toMatchObject({ code: 'assetMissing' })
  expect(renderLocalMedia).toHaveBeenCalledOnce()
})

it('accepts an AI image as background, says so on the slides and in the package, and never takes a slide for one', async () => {
  const aiImage = { provider: 'codex', model: 'gpt-synthetic', prompt: 'A lighthouse', source: null, onlyAi: true } as const
  const image = (mark: number) => { const bytes = Buffer.from(pixel); bytes.writeUInt32BE(mark, 16); return bytes.toString('base64') }
  const made = await saveAiImage(store, workspaceId, image(1), aiImage)
  const changed = await saveAiImage(store, workspaceId, image(2), { ...aiImage, onlyAi: false })
  const photo = join(directory, 'photo.png')
  await writeFile(photo, Buffer.from(image(3), 'base64'))
  const imported = await importStudioAsset(store, workspaceId, photo)
  const render = createStudioRenderer(store, undefined)
  const over = (assetId: string, type: 'generated' | 'owned') => render(workspaceId, { ...input, background: { assetId, rights: { type } } })

  // Whoever declares "only AI" must be right about it.
  for (const { id } of [changed!, imported]) await expect(over(id, 'generated')).rejects.toMatchObject({ code: 'renderBackgroundInvalid' })
  expect(renderLocalMedia).not.toHaveBeenCalled()
  const [slide] = await over(made!.id, 'generated')
  expect(slide).toMatchObject({ origin: 'generated', aiBackground: true })
  expect(slide).not.toHaveProperty('aiImage')
  await expect(over(slide!.id, 'owned')).rejects.toMatchObject({ code: 'renderBackgroundInvalid' })

  const draft = createDraft(store, workspaceId, { format: 'carousel', caption: 'Synthetic caption', assetIds: [slide!.id, made!.id] })
  const provenance = { sourceAssetId: made!.id, rights: { type: 'generated' }, ai: true }
  expect(draft.version.mediaProvenance?.[slide!.id]).toMatchObject(provenance)
  const { folder } = await exportStudioPackage(store, await prepareStudioPackage(store, workspaceId, draft.id, draft.version.id), directory)
  const { media } = JSON.parse(await readFile(join(directory, folder, 'manifest.json'), 'utf8')) as { media: unknown[] }
  expect(media).toEqual([expect.objectContaining({ backgroundProvenance: expect.objectContaining(provenance) }), expect.objectContaining({ aiImage })])
})

it('keeps the record of an imported background as it was before AI images', async () => {
  const photo = join(directory, 'photo.png')
  await writeFile(photo, pixel)
  const { id, sha256 } = await importStudioAsset(store, workspaceId, photo)
  await createStudioRenderer(store, undefined)(workspaceId, { ...input, background: { assetId: id, rights: { type: 'owned' } } })
  const record = { sourceAssetId: id, sourceSha256: sha256, sourceName: 'photo.png', rights: { type: 'owned' } }
  expect(vi.mocked(renderLocalMedia).mock.calls[0]![0].background?.fingerprint)
    .toBe('socialith-background-v1:' + createHash('sha256').update(JSON.stringify(record)).digest('hex'))
})
