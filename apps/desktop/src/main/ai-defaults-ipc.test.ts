// YIN-67: saved defaults reach the Codex turns of features without a model picker. The Codex process is mocked.
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'

const runTurn = vi.fn()
vi.mock('electron', () => ({ app: { isPackaged: false, on: () => {} }, dialog: {} }))
vi.mock('./agents/codex', async (original) => ({
  ...await original<typeof import('./agents/codex')>(), runWorkspaceCodexTurn: (...args: unknown[]) => runTurn(...args)
}))
const { registerAgent } = await import('./agent-ipc')
const { openStore } = await import('./storage/store')
const { ensureWorkspace } = await import('./services/drafts')

const origin = 'app://renderer'
const event = {
  senderFrame: { url: origin + '/index.html', parent: null },
  sender: Object.assign(new EventEmitter(), { isDestroyed: () => false, send: () => {} })
}
const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>()
const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!(event, ...args)
const register = () => registerAgent({ handle: (channel: string, fn: never) => handlers.set(channel, fn) } as never, [origin], store, () => null, folder)
let folder: string
let store: ReturnType<typeof openStore>
let workspaceId: string

beforeEach(() => {
  runTurn.mockReset().mockResolvedValue('model_unavailable')
  folder = mkdtempSync(join(tmpdir(), 'socialith-defaults-ipc-'))
  writeFileSync(join(folder, 'agent-settings.json'), JSON.stringify({ executable: join(folder, 'codex.exe') }))
  store = openStore(folder, join(import.meta.dirname, '../../drizzle'))
  workspaceId = ensureWorkspace(store, 'Synthetic workspace').id
  register()
})
afterEach(() => { store.close(); rmSync(folder, { recursive: true, force: true }) })

const research = () => call(IPC.researchCompetitors, crypto.randomUUID(), workspaceId, 'Field work', 'en')
const turn = (prompt?: string) => call(IPC.startAgentTurn, crypto.randomUUID(), { workspaceId, prompt, tools: [], locale: 'en' })
const lastInput = () => runTurn.mock.lastCall?.[2]

it('applies the saved Codex default to research and prompts, also after a restart, and reports a refusal', async () => {
  await call(IPC.saveAiDefaults, { codex: { model: 'gpt-synthetic', effort: 'high' } })
  register()
  expect(await call(IPC.readAiDefaults)).toEqual({ codex: { model: 'gpt-synthetic', effort: 'high' }, openRouter: null })
  expect(await research()).toEqual({ status: 'model_unavailable' })
  expect(lastInput()).toMatchObject({ model: 'gpt-synthetic', effort: 'high' })
  await turn('Hi')
  expect(lastInput()).toMatchObject({ model: 'gpt-synthetic', effort: 'high' })
  // A sign-in check has no turn to configure.
  await turn()
  expect(lastInput()).not.toHaveProperty('model')
})

it('sends no model without a default', async () => {
  await research()
  expect(lastInput()).not.toHaveProperty('model')
  expect(lastInput()).not.toHaveProperty('effort')
})

it('rejects a malformed save', async () => {
  await expect(call(IPC.saveAiDefaults, { codex: { model: 'a b', effort: null } })).rejects.toThrow('Invalid request')
  expect(await call(IPC.readAiDefaults)).toEqual({ codex: null, openRouter: null })
})
