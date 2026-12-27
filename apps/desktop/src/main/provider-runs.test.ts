// The number of paid requests the operator confirmed is a limit (ADR 0006). Dialog and provider are mocked.
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RunActivity } from '../shared/activity'
import type { ProviderChoice } from '../shared/ai-provider'
import type { StructuredRunner } from './agents/structured-runner'
import type { OpenRouterRunOptions } from './agents/openrouter'
import type { Sessions } from './provider-runs'
import { createRunTracker, statusOutcome } from './services/run-tracker'
import { ensureWorkspace } from './services/drafts'
import { openStore } from './storage/store'

const run = vi.fn<StructuredRunner>(async () => ({ status: 'completed', answer: '{}', costUsd: '0.001' }))
const routerRunner = vi.fn(({ onStep }: Pick<OpenRouterRunOptions, 'signal' | 'onStep'>): StructuredRunner => {
  onStep?.('thinking')
  return run
})
const confirmInApp = vi.fn(async () => true)
const listed = { status: 'completed' as const, models: [{ id: 'vendor/model', name: 'M', promptPrice: '0.000001', completionPrice: '0.000001', contextLength: 1 }] }
const listModels = vi.fn(async () => listed)
vi.mock('electron', () => ({ dialog: {} }))
vi.mock('./confirm', () => ({ confirmInApp: () => confirmInApp() }))
vi.mock('./agents/openrouter', () => ({
  MAX_OUTPUT_TOKENS: 8192,
  listOpenRouterModels: () => listModels(),
  openRouterRunner: (options: OpenRouterRunOptions) => routerRunner(options)
}))
const { createProviderRuns } = await import('./provider-runs')
let folder: string
let store: ReturnType<typeof openStore>
let runs: ReturnType<typeof createRunTracker>
let published: RunActivity[]
let workspaceId: string
const router: ProviderChoice = { provider: 'openrouter', model: 'vendor/model' }
const codex: ProviderChoice = { provider: 'codex', model: 'gpt-synthetic' }
const claude: ProviderChoice = { provider: 'claude', model: 'claude-synthetic' }
const sender = () => Object.assign(new EventEmitter(), { isDestroyed: () => false }) as never
const request = (choices = [router, codex]) => ({ kind: 'nicheBrief' as const, choices, paidCalls: 2, subject: () => 'a test', workspaceId, locale: 'en' as const })

beforeEach(() => {
  vi.clearAllMocks()
  confirmInApp.mockResolvedValue(true)
  listModels.mockResolvedValue(listed)
  folder = mkdtempSync(join(tmpdir(), 'socialith-provider-runs-'))
  store = openStore(folder, join(import.meta.dirname, '../../drizzle'))
  workspaceId = ensureWorkspace(store, 'Synthetic workspace').id
  published = []
  runs = createRunTracker({ store, publish: (activity) => published.push(activity) })
})
afterEach(() => { store.close(); rmSync(folder, { recursive: true, force: true }) })

function setup(over: Partial<Parameters<typeof createProviderRuns>[0]> = {}) {
  const start = vi.fn<Sessions['start']>(async (_id, _request, _text, options) => {
    options?.onStep?.('thinking')
    options?.structured?.onAnswer('{}')
    return 'completed'
  })
  const cancel = vi.fn()
  const read = vi.fn(async () => 'synthetic-key')
  const secrets = { isConfigured: async () => true, isEncryptionAvailable: () => true, read, save: async () => 'saved' as const, clear: async () => {} }
  return { start, cancel, read, secrets, provider: createProviderRuns({ window: () => ({}) as never, sessions: { start, cancel }, secrets, runs, ...over }) }
}

it('refuses a paid request above the confirmed number before it reads the key, and does not count Codex', async () => {
  const read = vi.fn(async () => 'synthetic-key')
  const start = vi.fn(async () => 'completed')
  const router: ProviderChoice = { provider: 'openrouter', model: 'vendor/model' }
  const codex: ProviderChoice = { provider: 'codex', model: 'gpt-synthetic' }
  const request = (work: (runners: (choice: ProviderChoice) => StructuredRunner) => Promise<unknown>) =>
    createProviderRuns({
      window: () => ({}) as never, sessions: { start, cancel: () => {} } as never, secrets: { isConfigured: async () => true, read } as never, runs
    }).start(Object.assign(new EventEmitter(), { isDestroyed: () => false }) as never, crypto.randomUUID(), {
      kind: 'nicheBrief', choices: [router, codex], paidCalls: 2, subject: () => 'a test', workspaceId, locale: 'en'
    }, (status) => status, work, () => 'completed')

  await request(async (runners) => {
    // Started together, as the authors of a panel are.
    const results = await Promise.allSettled([router, router, router, codex].map((choice) => runners(choice)('prompt', {})))
    expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled', 'rejected', 'fulfilled'])
  })
  expect([read, run, start].map((mock) => mock.mock.calls.length)).toEqual([2, 2, 1])
  // The count belongs to one confirmed run.
  await request(async (runners) => { await runners(router)('prompt', {}) })
  expect(run).toHaveBeenCalledTimes(3)
})

it('passes images to a CLI unread, and refuses them on OpenRouter before it reads the key', async () => {
  const { provider, start, read } = setup()
  const images = vi.fn(async () => [])
  const ask = (choice: ProviderChoice) => provider.start(sender(), crypto.randomUUID(), request([choice]), (status) => status,
    async (runners) => (await runners(choice)('synthetic', {}, images)).status, statusOutcome)
  expect(await ask(codex)).toBe('completed')
  expect(start.mock.calls[0]?.[3]?.images).toBe(images)
  await expect(ask(router)).rejects.toThrow('OpenRouter runs are text only')
  expect([images, read, run].every((mock) => mock.mock.calls.length === 0)).toBe(true)
})

it('starts no model when cancelled during the paid confirmation', async () => {
  let answer: (value: boolean) => void = () => {}
  confirmInApp.mockReturnValue(new Promise<boolean>((resolve) => { answer = resolve }))
  const { provider, start, read } = setup()
  const work = vi.fn(async () => 'completed')
  const id = crypto.randomUUID()
  const result = provider.start(sender(), id, request(), (status) => status, work, statusOutcome)
  await vi.waitFor(() => expect(confirmInApp).toHaveBeenCalled())
  expect(published.at(-1)?.entries.at(-1)).toEqual({ step: 'confirming', at: expect.any(Number) })
  runs.cancel(id)
  answer(true)
  expect(await result).toBe('cancelled')
  expect([start, read, run, work].every((mock) => mock.mock.calls.length === 0)).toBe(true)
  expect(runs.list(workspaceId).recent[0]).toMatchObject({ id, outcome: 'cancelled' })
})

it('sends nothing after cancellation while a key is being read', async () => {
  let loaded: (value: string) => void = () => {}
  const key = new Promise<string>((resolve) => { loaded = resolve })
  const { secrets } = setup()
  const read = vi.fn(() => key)
  const { provider } = setup({ secrets: { ...secrets, read } })
  const id = crypto.randomUUID()
  const result = provider.start(sender(), id, request([router]), (status) => status,
    async (runners) => (await runners(router)('synthetic', {})).status, statusOutcome)
  await vi.waitFor(() => expect(read).toHaveBeenCalled())
  provider.cancel(id)
  loaded('synthetic-key')
  expect(await result).toBe('cancelled')
  expect(run).not.toHaveBeenCalled()
})

it.each(['settings', 'models'] as const)('starts no confirmation or model after cancellation while loading %s', async (phase) => {
  let release: () => void = () => {}
  const pending = new Promise<void>((resolve) => { release = resolve })
  const { secrets } = setup()
  const configured = vi.fn(async () => { if (phase === 'settings') await pending; return true })
  if (phase === 'models') listModels.mockImplementationOnce(async () => { await pending; return listed })
  const { provider, start, read } = setup({ secrets: { ...secrets, isConfigured: configured } })
  const id = crypto.randomUUID()
  const work = vi.fn(async () => 'completed')
  const result = provider.start(sender(), id, request(), (status) => status, work, statusOutcome)
  await vi.waitFor(() => expect(phase === 'settings' ? configured : listModels).toHaveBeenCalled())
  runs.cancel(id)
  release()
  expect(await result).toBe('cancelled')
  expect([start, read, work, run, confirmInApp].every((mock) => mock.mock.calls.length === 0)).toBe(true)
  if (phase === 'settings') expect(listModels).not.toHaveBeenCalled()
  expect(published.at(-1)?.entries.some(({ step }) => step === 'confirming')).toBe(false)
})

it('aborts the signal of a running paid request', async () => {
  routerRunner.mockImplementationOnce(({ signal, onStep }) => async () => {
    onStep?.('thinking')
    return new Promise((resolve) => signal?.addEventListener('abort', () => resolve({ status: 'cancelled', answer: '', costUsd: null })))
  })
  const { provider } = setup()
  const id = crypto.randomUUID()
  const result = provider.start(sender(), id, request([router]), (status) => status,
    async (runners) => (await runners(router)('synthetic', {})).status, statusOutcome)
  await vi.waitFor(() => expect(routerRunner).toHaveBeenCalled())
  runs.cancel(id)
  expect(await result).toBe('cancelled')
  expect(routerRunner.mock.lastCall?.[0].signal?.aborted).toBe(true)
  expect(runs.list(workspaceId).recent[0]?.outcome).toBe('cancelled')
})

it('reports both models and their completion under the request id', async () => {
  const { provider, start } = setup()
  const id = crypto.randomUUID()
  expect(await provider.start(sender(), id, request([codex, claude]), (status) => status, async (runners) => {
    await Promise.all([codex, claude].map((choice) => runners(choice)('synthetic', {})))
    return 'completed'
  }, statusOutcome)).toBe('completed')
  expect(start.mock.calls.map(([turn]) => turn)).toEqual([expect.not.stringMatching(id), expect.not.stringMatching(id)])
  expect(published.every((activity) => activity.id === id)).toBe(true)
  const last = published.at(-1)
  expect(last).toMatchObject({ provider: null, model: null, outcome: 'completed' })
  for (const choice of [codex, claude]) {
    expect(last?.entries.filter(({ source }) => source?.provider === choice.provider)).toEqual([
      { step: 'preparing', source: choice, at: expect.any(Number) },
      { step: 'thinking', source: choice, at: expect.any(Number) },
      { step: 'finished', source: choice, at: expect.any(Number) }
    ])
  }
  expect(confirmInApp).not.toHaveBeenCalled()
})

it('sets one model in the meta and no source when the choices repeat', async () => {
  const { provider } = setup()
  await provider.start(sender(), crypto.randomUUID(), request([codex, { ...codex }]), (status) => status,
    async (runners) => (await runners(codex)('synthetic', {})).status, statusOutcome)
  expect(published.at(-1)).toMatchObject({ provider: 'codex', model: codex.model })
  expect(published.at(-1)?.entries.every(({ source }) => source === undefined)).toBe(true)
})

it('cancels every running CLI turn using its own id', async () => {
  const active = new Map<string, (status: 'cancelled') => void>()
  const start = vi.fn<Sessions['start']>((id) => new Promise((resolve) => active.set(id, resolve)))
  const cancel = vi.fn((id: string) => active.get(id)?.('cancelled'))
  const { provider } = setup({ sessions: { start, cancel } })
  const id = crypto.randomUUID()
  const result = provider.start(sender(), id, request([codex, claude]), (status) => status, async (runners) => {
    await Promise.all([codex, claude].map((choice) => runners(choice)('synthetic', {})))
    return 'completed'
  }, statusOutcome)
  await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(2))
  runs.cancel(id)
  await result
  expect(cancel.mock.calls).toEqual(start.mock.calls.map(([turn]) => [turn]))
  expect(runs.list(workspaceId).recent[0]?.outcome).toBe('cancelled')
})

it('returns what a model had already finished, and paid for, when the rest is cancelled', async () => {
  const { provider } = setup({ sessions: { start: (id) => new Promise((resolve) => pending.set(id, resolve)), cancel: (id) => pending.get(id)?.('cancelled') } })
  const pending = new Map<string, (status: 'cancelled') => void>()
  const id = crypto.randomUUID()
  const result = provider.start<unknown>(sender(), id, request(), (status) => status, (runners) =>
    Promise.all([router, codex].map((choice) => runners(choice)('synthetic', {}))), () => 'completed')
  await vi.waitFor(() => expect([run.mock.calls.length, pending.size]).toEqual([1, 1]))
  runs.cancel(id)
  expect(await result).toMatchObject([{ status: 'completed', costUsd: '0.001' }, { status: 'cancelled' }])
  expect(runs.list(workspaceId).recent[0]?.outcome).toBe('cancelled')
})
