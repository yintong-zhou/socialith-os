import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'

const showMessageBox = vi.fn()
const listOpenRouterModels = vi.fn()
const openRouterRunner = vi.fn()
vi.mock('electron', () => ({ dialog: { showMessageBox: (...args: unknown[]) => showMessageBox(...args) } }))
vi.mock('./agents/openrouter', () => ({
  MAX_OUTPUT_TOKENS: 8192,
  listOpenRouterModels: () => listOpenRouterModels(),
  openRouterRunner: (...args: unknown[]) => openRouterRunner(...args)
}))
const { paidCalls, perMillion, registerStrategy } = await import('./strategy-ipc')
const { openStore } = await import('./storage/store')
const { ensureWorkspace } = await import('./services/drafts')

describe('OpenRouter consent', () => {
  it('shows per-token prices per 1M tokens without float noise', () => {
    expect(perMillion('0.0000001')).toBe('0.1')
    expect(perMillion('0.000003')).toBe('3')
    expect(perMillion('0')).toBe('0')
    expect(perMillion(null)).toBeNull()
    expect(perMillion('abc')).toBeNull()
  })

  it('counts every paid call a suggestion can make', () => {
    const codex = { provider: 'codex' as const, model: 'gpt-5' }
    const router = { provider: 'openrouter' as const, model: 'vendor/model' }
    expect(paidCalls({ authors: [codex], critic: null })).toBe(0)
    expect(paidCalls({ authors: [codex], critic: router })).toBe(1)
    expect(paidCalls({ authors: [codex, router], critic: null })).toBe(1)
    expect(paidCalls({ authors: [codex, router], critic: router })).toBe(3)
  })
})

describe('suggestion consent in main', () => {
  const origin = 'app://renderer'
  let folder: string
  let store: ReturnType<typeof openStore>
  let workspace: string
  let configured: boolean
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>()
  const sender = Object.assign(new EventEmitter(), { isDestroyed: () => false })
  const event = { senderFrame: { url: origin + '/index.html', parent: null }, sender }
  const request = (model: string) => ({
    comparisonId: null, niche: 'Field work', current: null, mode: 'single', authors: [{ provider: 'openrouter', model }], critic: null
  })
  const suggest = (id: string, model: string) => handlers.get(IPC.suggestNicheBrief)!(event, id, workspace, request(model), 'en')

  beforeEach(() => {
    vi.clearAllMocks()
    folder = mkdtempSync(join(tmpdir(), 'socialith-strategy-'))
    store = openStore(folder, join(import.meta.dirname, '../../drizzle'))
    workspace = ensureWorkspace(store, 'Synthetic workspace').id
    configured = true
    listOpenRouterModels.mockResolvedValue({
      status: 'completed', models: [{ id: 'vendor/model', name: 'Model', promptPrice: '0.000001', completionPrice: '0.000002', contextLength: 1000 }]
    })
    const secrets = {
      isConfigured: async () => configured, isEncryptionAvailable: () => true, read: async () => 'synthetic-key',
      save: async () => 'saved' as const, clear: async () => {}
    }
    const sessions = { start: vi.fn(), cancel: vi.fn() }
    registerStrategy({ handle: (channel: string, fn: never) => handlers.set(channel, fn) } as never, [origin], store,
      () => ({}) as never, sessions, secrets)
  })
  afterEach(() => { store.close(); rmSync(folder, { recursive: true, force: true }) })

  it('refuses a model missing from the priced list without a dialog or a request', async () => {
    listOpenRouterModels.mockResolvedValue({
      status: 'completed', models: [{ id: 'vendor/unpriced', name: 'Model', promptPrice: null, completionPrice: '0.000002', contextLength: 1000 }]
    })
    for (const model of ['vendor/unlisted', 'vendor/unpriced']) {
      expect(await suggest(crypto.randomUUID(), model)).toEqual({ authors: [expect.objectContaining({ status: 'model_unavailable' })] })
    }
    expect(showMessageBox).not.toHaveBeenCalled()
    expect(openRouterRunner).not.toHaveBeenCalled()
  })

  it('refuses when the model list is unavailable', async () => {
    listOpenRouterModels.mockResolvedValue({ status: 'provider_error' })
    expect(await suggest(crypto.randomUUID(), 'vendor/model'))
      .toEqual({ authors: [expect.objectContaining({ status: 'configuration_rejected' })] })
    expect(showMessageBox).not.toHaveBeenCalled()
    expect(openRouterRunner).not.toHaveBeenCalled()
  })

  it('asks for no consent when no key is saved', async () => {
    configured = false
    expect(await suggest(crypto.randomUUID(), 'vendor/model')).toEqual({ authors: [expect.objectContaining({ status: 'not_configured' })] })
    expect(showMessageBox).not.toHaveBeenCalled()
  })

  it('sends nothing when the operator declines, and shows prices and the output cap', async () => {
    showMessageBox.mockResolvedValue({ response: 0 })
    expect(await suggest(crypto.randomUUID(), 'vendor/model')).toEqual({ authors: [expect.objectContaining({ status: 'declined' })] })
    const { detail } = showMessageBox.mock.calls[0]?.[1] as { detail: string }
    expect(detail).toContain('vendor/model: input 1, output 2 USD per 1M tokens')
    expect(detail).toContain('8,192')
    expect(openRouterRunner).not.toHaveBeenCalled()
  })

  it('refuses a duplicate request id while the first one waits for consent', async () => {
    let answer: (value: { response: number }) => void = () => {}
    showMessageBox.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    const id = crypto.randomUUID()
    const first = suggest(id, 'vendor/model')
    await vi.waitFor(() => expect(showMessageBox).toHaveBeenCalled())
    await expect(suggest(id, 'vendor/model')).rejects.toThrow()
    answer({ response: 0 })
    expect(await first).toEqual({ authors: [expect.objectContaining({ status: 'declined' })] })
  })
})
