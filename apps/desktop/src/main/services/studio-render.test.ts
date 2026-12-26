import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { StudioRenderInput } from '../../shared/studio-render'
import { BrowserUnavailableError, renderLocalMedia } from '../rendering/local-pilot'
import * as assetStorage from '../storage/assets'
import { openStore, type Store } from '../storage/store'
import { logEvent } from './app-log'
import { ensureWorkspace } from './drafts'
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
