import type { IpcMainInvokeEvent } from 'electron'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RunActivity, RunOutcome } from '../shared/activity'
import { IPC } from '../shared/ipc'
import type { StudioError } from '../shared/studio'
import { registerActivity } from './activity-ipc'
import type { IpcHandlers } from './ipc'
import { ensureWorkspace } from './services/drafts'
import { createRunTracker, type RunTracker } from './services/run-tracker'
import { StudioFailure } from './services/studio-media'
import { createStudioRenderer } from './services/studio-render'
import { openStore, type Store } from './storage/store'
import { registerStudio } from './studio-ipc'

vi.mock('electron', () => ({ app: {}, dialog: {} }))
vi.mock('./services/studio-render', () => ({ createStudioRenderer: vi.fn() }))

const render = vi.fn<ReturnType<typeof createStudioRenderer>>()
const handlers = new Map<string, Parameters<IpcHandlers['handle']>[1]>()
const ipc: IpcHandlers = { handle: (channel, handler) => { handlers.set(channel, handler) } }
const origin = 'app://renderer'
const event = { senderFrame: { url: `${origin}/index.html`, parent: null } } as IpcMainInvokeEvent
const input = { format: 'carousel', topic: 'Synthetic', panels: [
  { headline: 'First', body: 'First slide' }, { headline: 'Second', body: 'Second slide' }
] }
let directory: string
let store: Store
let workspaceId: string
let runs: RunTracker
let published: RunActivity[]

async function call(channel: string, ...args: unknown[]): Promise<unknown> {
  const handler = handlers.get(channel)
  if (!handler) throw new Error('Missing test handler')
  return handler(event, ...args)
}

beforeEach(() => {
  render.mockReset().mockResolvedValue([])
  vi.mocked(createStudioRenderer).mockReturnValue(render)
  directory = mkdtempSync(join(tmpdir(), 'socialith-render-ipc-'))
  store = openStore(join(directory, 'store'), join(import.meta.dirname, '../../drizzle'))
  workspaceId = ensureWorkspace(store, 'Synthetic workspace').id
  published = []
  runs = createRunTracker({ store, publish: (activity) => published.push(activity) })
  registerStudio(ipc, [origin], store, () => null, runs)
  registerActivity(ipc, [origin], runs)
})

afterEach(() => {
  store.close()
  rmSync(directory, { recursive: true, force: true })
})

it('tracks the render id and metadata and forwards live progress to the tracker', async () => {
  const runId = crypto.randomUUID()
  render.mockImplementationOnce(async (_, __, report) => {
    report?.('rendering', { done: 1, total: 2 })
    return []
  })
  await expect(call(IPC.renderStudioMedia, runId, workspaceId, input)).resolves.toEqual({ ok: true, value: [] })
  expect(published.at(-1)).toMatchObject({ id: runId, kind: 'render', workspaceId, provider: null, model: null, outcome: 'completed' })
  expect(published.some(({ progress }) => progress?.done === 1 && progress.total === 2)).toBe(true)
  expect(runs.list(workspaceId).recent).toMatchObject([{ id: runId, outcome: 'completed' }])
})

const outcomes: [StudioError, RunOutcome][] = [
  ['renderCancelled', 'cancelled'], ['renderFailed', 'failed'], ['operationFailed', 'failed'],
  ['renderBusy', 'refused'], ['workspaceMissing', 'refused'], ['renderBrowserUnavailable', 'refused'],
  ['renderEncoderUnavailable', 'refused'], ['assetMissing', 'refused'], ['renderBackgroundInvalid', 'refused'],
  ['renderBackgroundTooLarge', 'refused'], ['renderTextOverflow', 'refused']
]

it.each(outcomes)('records %s as %s from the studio result', async (error, outcome) => {
  render.mockRejectedValueOnce(new StudioFailure(error))
  await expect(call(IPC.renderStudioMedia, crypto.randomUUID(), workspaceId, input)).resolves.toEqual({ ok: false, error })
  expect(published.at(-1)?.outcome).toBe(outcome)
  expect(runs.list(workspaceId).recent.map(({ outcome }) => outcome)).toEqual(outcome === 'refused' ? [] : [outcome])
})

it('records unexpected failures as failed after studioResult converts them into operationFailed', async () => {
  render.mockRejectedValueOnce(new Error('Synthetic internal error'))
  await expect(call(IPC.renderStudioMedia, crypto.randomUUID(), workspaceId, input))
    .resolves.toEqual({ ok: false, error: 'operationFailed' })
  expect(published.at(-1)?.outcome).toBe('failed')
})

it('delivers cancelRun through the real tracker to the active render signal', async () => {
  const runId = crypto.randomUUID()
  render.mockImplementationOnce(async (_, __, ___, signal) => {
    if (!signal) throw new Error('Expected the cancellation signal')
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new StudioFailure('renderCancelled'))))
  })
  const pending = call(IPC.renderStudioMedia, runId, workspaceId, input)
  expect(render).toHaveBeenCalledOnce()
  await call(IPC.cancelRun, runId)
  await expect(pending).resolves.toEqual({ ok: false, error: 'renderCancelled' })
  expect(published.at(-1)?.outcome).toBe('cancelled')
  expect(runs.list(workspaceId)).toMatchObject({ active: [], recent: [{ id: runId, outcome: 'cancelled' }] })
})

it('requires a UUID run id before rendering or tracking', async () => {
  await expect(call(IPC.renderStudioMedia, workspaceId, input)).rejects.toThrow('Invalid request')
  await expect(call(IPC.renderStudioMedia, 'invalid', workspaceId, input)).rejects.toThrow('Invalid request')
  expect(render).not.toHaveBeenCalled()
  expect(published).toEqual([])
})
