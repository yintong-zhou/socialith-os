// YIN-66: what the call sites record. Real log file in a temporary folder; every provider is mocked.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { afterEach, beforeEach, expect, it, vi, type TestContext } from 'vitest'
import { z } from 'zod'
import type { AgentTurnRequest, AgentTurnStatus, CodexTurnStatus } from '../shared/agent'
import { IPC } from '../shared/ipc'
import type { McpTool } from '../shared/mcp'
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
const { registerMcpSettings } = await import('./mcp/settings')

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

const migrations = join(import.meta.dirname, '../../drizzle')
const requestFailed = { isError: true, content: [{ type: 'text', text: 'Request failed' }] }

/** The real listener and SDK client over HTTP. */
async function mcpClient({ onTestFinished }: TestContext, tools: McpTool[]) {
  // Its own folder: these hooks run after afterEach, in reverse order.
  const data = mkdtempSync(join(tmpdir(), 'socialith-wiring-mcp-'))
  onTestFinished(() => rmSync(data, { recursive: true, force: true }))
  const store = openStore(data, migrations)
  onTestFinished(() => store.close())
  const token = 'synthetic-socialith-token-for-local-tests'
  const listener = await startMcpServer({ store, workspaceId: ensureWorkspace(store, 'Synthetic workspace').id, token, tools, port: 0 })
  onTestFinished(listener.close)
  const client = new Client({ name: 'synthetic-client', version: '1.0.0' })
  onTestFinished(() => client.close())
  await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:' + listener.port + '/mcp'), {
    requestInit: { headers: { authorization: 'Bearer ' + token } }
  }))
  return { client, breakTable: (name: string) => store.client.exec(`ALTER TABLE ${name} RENAME TO ${name}_gone`) }
}

it('records an unexpected MCP failure once, but not a denied or invalid call', async (context) => {
  const { client, breakTable } = await mcpClient(context, ['list_drafts', 'get_draft', 'get_skill_instructions'])
  const uri = 'socialith://drafts/' + crypto.randomUUID()
  for (const [name, args] of [
    ['archive_draft', { draftId: crypto.randomUUID() }], ['no_such_tool', {}], ['get_draft', { draftId: SECRET }],
    ['get_draft', { draftId: crypto.randomUUID() }], ['get_skill_instructions', { sourceId: 'instagram-agent-skill', skillName: 'unknown' }]
  ] as const) await expect(client.callTool({ name, arguments: args })).resolves.toMatchObject({ isError: true })
  await expect(client.readResource({ uri: 'socialith://workspace' })).rejects.toThrow('Action not permitted')
  await expect(client.readResource({ uri })).rejects.toThrow()
  expect(recorded()).toEqual([])

  breakTable('contents')
  const failure = expect.objectContaining({ level: 'error', source: 'mcp', event: 'mcp_request_failed' })
  await expect(client.callTool({ name: 'list_drafts' })).resolves.toMatchObject(requestFailed)
  expect(recorded()).toEqual([failure])
  await expect(client.readResource({ uri })).rejects.toThrow('Request failed')
  expect(recorded()).toEqual([failure, failure])
  // The audit insert now fails as well: still one entry per call.
  breakTable('agent_audit_events')
  await expect(client.callTool({ name: 'list_drafts' })).resolves.toMatchObject(requestFailed)
  await expect(client.readResource({ uri })).rejects.toThrow('Request failed')
  expect(recorded()).toHaveLength(4)
})

it('records a failing audit insert, which turns a good MCP answer into an error', async (context) => {
  const { client, breakTable } = await mcpClient(context, ['list_drafts'])
  breakTable('agent_audit_events')
  await expect(client.callTool({ name: 'list_drafts' })).resolves.toMatchObject(requestFailed)
  expect(recorded()).toEqual([expect.objectContaining({ source: 'mcp', event: 'mcp_request_failed' })])
})

it('records an MCP start failure from Settings once, as an MCP failure', async () => {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>()
  const changeListener = async () => { throw Object.assign(new Error(SECRET), { code: 'EADDRINUSE' }) }
  registerMcpSettings(logIpcFailures({ handle: (channel: string, fn: never) => handlers.set(channel, fn) } as never), [origin],
    { changeListener } as never, () => null)
  const call = (workspaceId: string | null) => handlers.get(IPC.setMcpWorkspace)!(event, workspaceId)
  await expect(call(crypto.randomUUID())).rejects.toThrow(/^Request failed$/)
  await expect(call(null)).rejects.toThrow(/^Request failed$/)
  const details = { level: 'error', channel: IPC.setMcpWorkspace, errorName: 'Error', errorCode: 'EADDRINUSE' }
  expect(recorded()).toEqual([{ ...details, source: 'mcp', event: 'mcp_start_failed' }, { ...details, source: 'ipc', event: 'ipc_failed' }])
})

it('keeps the cause of an MCP port conflict', async () => {
  const taken = createServer()
  await new Promise<void>((resolve) => taken.listen(0, '127.0.0.1', resolve))
  const store = openStore(folder, migrations)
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
