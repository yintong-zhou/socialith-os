import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser } from 'playwright'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { StudioRenderInput } from '../../shared/studio-render'
import { rasterizeBackground, type BackgroundImage } from './background'
import { BrowserUnavailableError, renderLocalMedia } from './local-pilot'

const command = vi.hoisted(() => vi.fn<(path: string, args: string[], options: { signal: AbortSignal }) => Promise<unknown>>())
vi.mock('node:child_process', () => ({ execFile: Object.assign(vi.fn(), { [Symbol.for('nodejs.util.promisify.custom')]: command }) }))
vi.mock('playwright', () => ({ chromium: { launch: vi.fn() } }))
vi.mock('./background', async (original) => ({
  ...await original<typeof import('./background')>(), rasterizeBackground: vi.fn()
}))

const input: StudioRenderInput = { format: 'carousel', topic: 'Synthetic', panels: [
  { headline: 'First', body: 'First slide' }, { headline: 'Second', body: 'Second slide' }
] }
const jpeg = Buffer.from([255, 216, 255, 219, 0, 4, 0, 0, 0, 0, 255, 217])
const page = {
  setViewportSize: vi.fn(), viewportSize: () => ({ width: 1080, height: 1920 }),
  setContent: vi.fn<(html: string) => Promise<void>>(), close: vi.fn(), evaluate: vi.fn<(run: unknown, time: number) => Promise<void>>(),
  locator: (selector: string) => ({
    boundingBox: async () => ({ x: 0, y: selector === 'header' ? 0 : selector === 'article' ? 20 : 40, width: 100, height: 10 })
  }),
  screenshot: vi.fn(async ({ path }: { path?: string }) => {
    if (path) await writeFile(path, jpeg)
    return jpeg
  })
}
const context = { route: vi.fn(), newPage: vi.fn(async () => page) }
const browser = { newContext: vi.fn(async () => context), close: vi.fn(async () => {}) }
const asBrowser = () => browser as unknown as Browser
let directory: string

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (error: unknown) => void = () => {}
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

beforeEach(async () => {
  vi.clearAllMocks()
  directory = await mkdtemp(join(tmpdir(), 'socialith-render-local-'))
  browser.close.mockReset().mockResolvedValue(undefined)
  vi.mocked(chromium.launch).mockReset().mockResolvedValue(asBrowser())
  vi.mocked(rasterizeBackground).mockResolvedValue('data:image/png;base64,AAAA')
  command.mockReset().mockResolvedValue({ stdout: '', stderr: '' })
})

afterEach(async () => {
  vi.restoreAllMocks()
  await rm(directory, { recursive: true, force: true })
})

it('reports every finished slide from zero to the total without background or encoding steps', async () => {
  const report = vi.fn()
  const result = await renderLocalMedia({ input, outputParent: directory, report })
  expect(result.files.map((file) => file.slice(-12))).toEqual(['slide-01.jpg', 'slide-02.jpg'])
  expect(report.mock.calls).toEqual([0, 1, 2].map((done) => ['rendering', { done, total: 2 }]))
  expect(command).not.toHaveBeenCalled()
  expect(browser.close).toHaveBeenCalledOnce()
})

it('reports background before decoding, then renders the slides', async () => {
  const bytes = new Uint8Array(24)
  const header = new DataView(bytes.buffer)
  header.setUint32(16, 1)
  header.setUint32(20, 1)
  const background: BackgroundImage = { bytes, mime: 'image/png', fingerprint: 'synthetic' }
  const report = vi.fn()
  await renderLocalMedia({
    input: { ...input, background: { assetId: crypto.randomUUID(), rights: { type: 'owned' } } },
    background, outputParent: directory, report
  })
  expect(report.mock.calls[0]).toEqual(['background'])
  expect(report.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(rasterizeBackground).mock.invocationCallOrder[0] ?? 0)
  expect(report.mock.calls.slice(1)).toEqual([0, 1, 2].map((done) => ['rendering', { done, total: 2 }]))
})

it('reports all frames across all scenes and encoding immediately before FFmpeg without a percentage', async () => {
  const report = vi.fn()
  const result = await renderLocalMedia({ input: { ...input, format: 'reel' }, outputParent: directory, ffmpegPath: join(directory, 'ffmpeg.exe'), report })
  expect(report.mock.calls).toEqual([
    ...Array.from({ length: 145 }, (_, done) => ['rendering', { done, total: 144 }]), ['encoding']
  ])
  expect(report.mock.invocationCallOrder.at(-1)).toBeLessThan(command.mock.invocationCallOrder[0] ?? 0)
  expect(command).toHaveBeenCalledWith(expect.any(String), expect.any(Array), expect.objectContaining({ signal: expect.any(AbortSignal) }))
  expect(await readdir(result.directory)).toEqual([])
})

it('checks each Reel scene settled, then moves its animations one frame at a time', async () => {
  await renderLocalMedia({ input: { ...input, format: 'reel' }, outputParent: directory, ffmpegPath: join(directory, 'ffmpeg.exe') })
  const scene = [3000, ...Array.from({ length: 72 }, (_, frame) => (frame + 1) / 24 * 1000)]
  expect(page.evaluate.mock.calls.map(([, time]) => time)).toEqual([...scene, ...scene])
  const [first, second] = page.setContent.mock.calls.map(([html]) => html)
  expect(first).toContain('h1 { animation: none; }')
  expect(second).not.toContain('h1 { animation: none; }')
  expect(first + second!).not.toContain('<script')
})

it('rejects a cancelled request before launching the browser', async () => {
  await expect(renderLocalMedia({ input, outputParent: directory, signal: AbortSignal.abort() })).rejects.toMatchObject({ name: 'AbortError' })
  expect(chromium.launch).not.toHaveBeenCalled()
  expect(await readdir(directory)).toEqual([])
})

it('cancels while launch is pending, removes staging immediately and closes a late browser', async () => {
  const launched = deferred<Browser>()
  const started = deferred<void>()
  vi.mocked(chromium.launch).mockImplementationOnce(() => { started.resolve(); return launched.promise })
  const controller = new AbortController()
  const pending = renderLocalMedia({ input, outputParent: directory, signal: controller.signal })
  await started.promise
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(await readdir(directory)).toEqual([])
  launched.resolve(asBrowser())
  await vi.waitFor(() => expect(browser.close).toHaveBeenCalledOnce())
  expect(browser.newContext).not.toHaveBeenCalled()
})

it('closes the browser on cancellation during a screenshot and removes the staging directory', async () => {
  const started = deferred<void>()
  const screenshot = deferred<typeof jpeg>()
  page.screenshot.mockImplementationOnce(() => { started.resolve(); return screenshot.promise })
  browser.close.mockImplementation(async () => { screenshot.reject(new Error('Browser closed')) })
  const controller = new AbortController()
  const pending = renderLocalMedia({ input, outputParent: directory, signal: controller.signal })
  await started.promise
  controller.abort()
  await expect(pending).rejects.toThrow('Browser closed')
  expect(browser.close).toHaveBeenCalled()
  expect(await readdir(directory)).toEqual([])
})

it('passes cancellation to the running encoder and closes the browser', async () => {
  const started = deferred<AbortSignal>()
  command.mockImplementationOnce(async (_, __, { signal }) => {
    started.resolve(signal)
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  })
  const controller = new AbortController()
  const pending = renderLocalMedia({ input: { ...input, format: 'reel' }, outputParent: directory, ffmpegPath: join(directory, 'ffmpeg.exe'), signal: controller.signal })
  const encoderSignal = await started.promise
  controller.abort()
  expect(encoderSignal.aborted).toBe(true)
  expect(browser.close).toHaveBeenCalled()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(await readdir(directory)).toEqual([])
})

it('still stops at the time limit, counted from the open browser', async () => {
  const timeout = new AbortController()
  const limit = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
  vi.mocked(chromium.launch).mockImplementationOnce(async () => { expect(limit).not.toHaveBeenCalled(); return asBrowser() })
  const started = deferred<void>()
  const screenshot = deferred<typeof jpeg>()
  page.screenshot.mockImplementationOnce(() => { started.resolve(); return screenshot.promise })
  browser.close.mockImplementation(async () => { screenshot.reject(new Error('Browser closed')) })
  const caller = new AbortController()
  const pending = renderLocalMedia({ input, outputParent: directory, signal: caller.signal })
  await started.promise
  expect(limit).toHaveBeenCalledWith(135_000)
  timeout.abort(new DOMException('Time limit', 'TimeoutError'))
  await expect(pending).rejects.toThrow('Browser closed')
  expect(caller.signal.aborted).toBe(false)
  expect(await readdir(directory)).toEqual([])
})

it('keeps browser launch errors distinct and cleans staging', async () => {
  vi.mocked(chromium.launch).mockRejectedValueOnce(new Error('Browser not installed'))
  await expect(renderLocalMedia({ input, outputParent: directory })).rejects.toBeInstanceOf(BrowserUnavailableError)
  expect(await readdir(directory)).toEqual([])
})
