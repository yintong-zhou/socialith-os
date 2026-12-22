// YIN-67, YIN-68: saved defaults and section choices reach the Codex turns of features without a model picker. The Codex process is mocked.
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'

const runTurn = vi.fn()
const runClaude = vi.fn()
const app = vi.hoisted(() => ({ isPackaged: false, on: () => {} }))
vi.mock('electron', () => ({ app, dialog: {} }))
vi.mock('./agents/claude-turn', () => ({ runClaudeTurn: (...args: unknown[]) => runClaude(...args) }))
vi.mock('./agents/codex', async (original) => ({
  ...await original<typeof import('./agents/codex')>(), runWorkspaceCodexTurn: (...args: unknown[]) => runTurn(...args)
}))
const { registerAgent } = await import('./agent-ipc')
const { openStore } = await import('./storage/store')
const { ensureWorkspace } = await import('./services/drafts')

const none = { codex: null, claude: null, openRouter: null, sections: { research: null, contentStudio: null, strategy: null, troubleshooting: null } }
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
  runClaude.mockReset().mockResolvedValue('rate_limited')
  app.isPackaged = false
  folder = mkdtempSync(join(tmpdir(), 'socialith-defaults-ipc-'))
  writeFileSync(join(folder, 'agent-settings.json'), JSON.stringify({ executable: join(folder, 'codex.exe') }))
  writeFileSync(join(folder, 'claude-settings.json'), JSON.stringify({ executable: join(folder, 'claude.exe') }))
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
  expect(await call(IPC.readAiDefaults)).toEqual({ ...none, codex: { model: 'gpt-synthetic', effort: 'high' } })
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

it('starts no run on another model when the defaults cannot be read', async () => {
  mkdirSync(join(folder, 'ai-defaults.json'))
  await expect(research()).rejects.toThrow('Request failed')
  await expect(turn('Hi')).rejects.toThrow('Request failed')
  expect(runTurn).not.toHaveBeenCalled()
})

it('gives Research its own model while conversation turns keep the Codex default', async () => {
  await call(IPC.saveAiDefaults, { codex: { model: 'gpt-synthetic', effort: 'high' } })
  await call(IPC.saveAiDefaults, { sections: { research: { provider: 'codex', model: 'gpt-research', effort: null } } })
  await research()
  expect(lastInput()).toMatchObject({ model: 'gpt-research' })
  // The effort of the default belongs to the default model only.
  expect(lastInput()).not.toHaveProperty('effort')
  await turn('Hi')
  expect(lastInput()).toMatchObject({ model: 'gpt-synthetic', effort: 'high' })
})

it('runs a Claude choice on Claude Code and never on Codex', async () => {
  await call(IPC.saveAiDefaults, { sections: { research: { provider: 'claude', model: 'claude-synthetic', effort: 'low' } } })
  expect(await research()).toEqual({ status: 'rate_limited' })
  expect(runTurn).not.toHaveBeenCalled()
  const [settings, input, observer] = runClaude.mock.lastCall!
  expect(settings).toEqual({ executable: join(folder, 'claude.exe'), configDir: join(folder, 'claude-home'), cwd: join(folder, 'claude-turns') })
  expect(input).toMatchObject({ model: 'claude-synthetic', effort: 'low', mcpTools: [] })
  expect(observer.structured).toMatchObject({ webSearch: true })
  // A conversation turn stays on Codex.
  await turn('Hi')
  expect(runClaude).toHaveBeenCalledTimes(1)
  expect(runTurn).toHaveBeenCalledTimes(1)
})

it('keeps the two CLIs in separate slots and cancels only the named turn', async () => {
  runClaude.mockImplementation((_settings, _input, { signal }) =>
    new Promise((resolve) => signal.addEventListener('abort', () => resolve('cancelled'))))
  const id = crypto.randomUUID()
  const listed = call(IPC.listGenerationModels, id, workspaceId, 'claude', 'en')
  await vi.waitFor(() => expect(runClaude).toHaveBeenCalled())
  expect(await call(IPC.listGenerationModels, crypto.randomUUID(), workspaceId, 'codex', 'en')).toEqual({ status: 'model_unavailable' })
  expect(await call(IPC.listGenerationModels, crypto.randomUUID(), workspaceId, 'claude', 'en')).toEqual({ status: 'busy' })
  await call(IPC.cancelAgentTurn, id)
  expect(await listed).toEqual({ status: 'cancelled' })
})

it('refuses Claude models in a packaged build unless the owner opts in (ADR 0007)', async () => {
  app.isPackaged = true
  register()
  await call(IPC.saveAiDefaults, { sections: { research: { provider: 'claude', model: 'claude-synthetic', effort: null } } })
  expect(await call(IPC.listGenerationModels, crypto.randomUUID(), workspaceId, 'claude', 'en')).toEqual({ status: 'unavailable' })
  expect(await research()).toEqual({ status: 'unavailable' })
  expect(runClaude).not.toHaveBeenCalled()
  expect(runTurn).not.toHaveBeenCalled()
  vi.stubEnv('SOCIALITH_CLAUDE_TERMINAL', '1')
  register()
  vi.unstubAllEnvs()
  expect(await research()).toEqual({ status: 'rate_limited' })
})

it.each([
  ['a malformed model', { codex: { model: 'a b', effort: null } }],
  ['a provider the section does not support', { sections: { research: { provider: 'openrouter', model: 'vendor/model' } } }]
])('refuses to save %s', async (_name, patch) => {
  await expect(call(IPC.saveAiDefaults, patch)).rejects.toThrow('Invalid request')
  expect(await call(IPC.readAiDefaults)).toEqual(none)
})
