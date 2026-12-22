// YIN-66: what the call sites record. Real log file in a temporary folder; every provider is mocked.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { AgentTurnRequest, AgentTurnStatus, CodexTurnStatus } from '../shared/agent'
import { IPC } from '../shared/ipc'
import { createClaudeTerminal } from './agents/claude'
import { listOpenRouterModels, openRouterRunner } from './agents/openrouter'
import { createAgentSessions } from './agents/sessions'
import { createHandler, logIpcFailures, setLockCheck } from './ipc'
import { startMcpServer } from './mcp/http'
import { createAppLog, errorDetails, setAppLog, type AppLog } from './services/app-log'
import { ensureWorkspace } from './services/drafts'
import { openStore } from './storage/store'

vi.mock('electron', () => ({ app: {}, dialog: {} }))
const { studioResult } = await import('./studio-ipc')

const SECRET = 'C:\\Users\\someone sk-or-v1-synthetic someone@example.com'
const origin = 'app://renderer'
const event = { senderFrame: { url: origin + '/index.html', parent: null } }
let folder: string
let log: AppLog
/** Recorded entries without id and time, oldest first. */
const recorded = () => log.read().entries.reverse()
  .map((entry) => Object.fromEntries(Object.entries(entry).filter(([field]) => field !== 'id' && field !== 'time')))

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'socialith-wiring-'))
  log = createAppLog(folder)
  setAppLog(log)
})
afterEach(() => {
  setAppLog(undefined)
  setLockCheck(() => false)
  vi.restoreAllMocks()
  const file = join(folder, 'logs', 'app.jsonl')
  if (existsSync(file)) for (const part of SECRET.split(' ')) expect(readFileSync(file, 'utf8')).not.toContain(JSON.stringify(part).slice(1, -1))
  rmSync(folder, { recursive: true, force: true })
})

function register(run: (value: string) => unknown) {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>()
  logIpcFailures({ handle: (channel: string, fn: never) => handlers.set(channel, fn) } as never)
    .handle(IPC.readProfile, createHandler([origin], z.tuple([z.string()]), run))
  return handlers.get(IPC.readProfile)!
}

it('records a failed IPC call with its channel and no content, and rejects as before', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const call = register(() => { throw Object.assign(new TypeError(SECRET), { code: 'ENOENT', path: SECRET }) })
  await expect(call(event, SECRET)).rejects.toThrow(/^Request failed$/)
  await expect(call(event, 42)).rejects.toThrow(/^Invalid request$/)
  await expect(call({ senderFrame: null }, SECRET)).rejects.toThrow(/^Request refused$/)
  const ipc = { source: 'ipc', channel: IPC.readProfile }
  expect(recorded()).toEqual([
    { ...ipc, level: 'error', event: 'ipc_failed', errorName: 'TypeError', errorCode: 'ENOENT' },
    { ...ipc, level: 'warning', event: 'ipc_invalid_request' },
    { ...ipc, level: 'warning', event: 'ipc_refused' }
  ])
})

it('records nothing for a successful call or while the app is locked', async () => {
  const call = register((value) => value)
  await expect(call(event, 'ok')).resolves.toBe('ok')
  setLockCheck(() => true)
  await expect(call(event, 'ok')).rejects.toThrow('App locked')
  expect(recorded()).toEqual([])
})

it('records an unexpected Studio failure, which is returned instead of thrown', async () => {
  const call = register(() => studioResult(() => { throw new RangeError(SECRET) }))
  await expect(call(event, 'x')).resolves.toEqual({ ok: false, error: 'operationFailed' })
  expect(recorded()).toEqual([{ level: 'error', source: 'ipc', event: 'ipc_failed', channel: IPC.readProfile, errorName: 'RangeError' }])
})

const turn: AgentTurnRequest = { workspaceId: crypto.randomUUID(), prompt: SECRET, tools: [], locale: 'en' }
const codex = (status: CodexTurnStatus, allowed = true) => createAgentSessions({
  settings: async () => ({ executable: SECRET, codexHome: SECRET }), confirmTools: async () => allowed, runTurn: async () => status
})

it.each<AgentTurnStatus>(['completed', 'ready', 'cancelled'])('records nothing when a Codex turn ends as %s', async (status) => {
  await codex(status as CodexTurnStatus).start('t', turn, () => {})
  expect(recorded()).toEqual([])
})

it('records nothing when the operator declines the Codex tools', async () => {
  await expect(codex('completed', false).start('t', { ...turn, tools: ['get_workspace'] }, () => {})).resolves.toBe('declined')
  expect(recorded()).toEqual([])
})

it('records Codex failures, separately for a turn and for a model list', async () => {
  await codex('model_unavailable').start('t', turn, () => {})
  await codex('timed_out').start('t', { ...turn, prompt: undefined }, () => {}, { onModels: () => {} })
  expect(recorded()).toEqual([
    { level: 'error', source: 'codex', event: 'provider_run_failed', status: 'model_unavailable' },
    { level: 'error', source: 'codex', event: 'provider_models_failed', status: 'timed_out' }
  ])
})

it('records OpenRouter failures but not a cancel', async () => {
  const run = (fetch: typeof globalThis.fetch, signal?: AbortSignal) =>
    openRouterRunner({ key: 'synthetic', model: 'vendor/model', fetch, signal })(SECRET, {})
  const failing = async () => new Response(SECRET, { status: 429 })
  await run(failing, AbortSignal.abort())
  expect(recorded()).toEqual([])
  await run(failing)
  await listOpenRouterModels({ fetch: async () => { throw new Error(SECRET) } })
  expect(recorded()).toEqual([
    { level: 'error', source: 'openrouter', event: 'provider_run_failed', status: 'rate_limited' },
    { level: 'error', source: 'openrouter', event: 'provider_models_failed', status: 'provider_error' }
  ])
})

it('keeps the raw Claude start error out of the console and the log', async () => {
  const print = vi.spyOn(console, 'error').mockImplementation(() => {})
  const terminal = createClaudeTerminal({
    settings: async () => { throw Object.assign(new Error(SECRET), { code: 'EACCES' }) }
  } as never)
  await expect(terminal.start('s', { tools: [] } as never, { output: () => {}, exit: () => {} })).resolves.toBe('unavailable')
  expect(print.mock.calls).toEqual([['Claude Code session failed to start']])
  expect(recorded()).toEqual([{ level: 'error', source: 'claude', event: 'claude_session_failed', errorName: 'Error', errorCode: 'EACCES' }])
})

it('keeps the cause of an MCP port conflict', async () => {
  const taken = createServer()
  await new Promise<void>((resolve) => taken.listen(0, '127.0.0.1', resolve))
  const store = openStore(folder, join(import.meta.dirname, '../../drizzle'))
  try {
    const failure = await startMcpServer({
      store, workspaceId: ensureWorkspace(store, 'Synthetic workspace').id, port: (taken.address() as AddressInfo).port
    }).then(() => undefined, (error: unknown) => error)
    expect((failure as Error).message).toBe('The MCP port is already in use')
    expect(errorDetails(failure)).toEqual({ errorName: 'McpStartupError', errorCode: 'EADDRINUSE' })
  } finally {
    store.close()
    taken.close()
  }
})
