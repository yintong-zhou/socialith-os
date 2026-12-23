import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { openStore } from '../storage/store'

const spawn = vi.fn(() => { throw new Error('spawned') })
const startMcpServer = vi.fn()
vi.mock('node:child_process', async (original) => ({ ...await original<typeof import('node:child_process')>(), spawn: () => spawn() }))
vi.mock('../mcp/http', () => ({ startMcpServer: () => startMcpServer() }))
const { parseCodexLogin, runWorkspaceCodexTurn } = await import('./codex')

it('runs without a workspace only when the turn has no MCP tools, and still verifies a given workspace', async ({ onTestFinished }) => {
  const folder = mkdtempSync(join(tmpdir(), 'socialith-codex-'))
  const store = openStore(folder, join(import.meta.dirname, '../../../drizzle'))
  onTestFinished(() => { store.close(); rmSync(folder, { recursive: true, force: true }) })
  const codexHome = join(folder, 'codex-home')
  const run = (input: { workspaceId?: string; mcpTools?: ['get_workspace'] }) =>
    runWorkspaceCodexTurn(store, { executable: join(folder, 'codex.exe'), codexHome }, { prompt: 'Hi', ...input }, { onText: () => {} })

  await expect(run({ mcpTools: ['get_workspace'] })).resolves.toBe('configuration_rejected')
  await expect(run({ workspaceId: crypto.randomUUID() })).rejects.toThrow('Workspace not found')
  await expect(run({ workspaceId: '' })).rejects.toThrow()
  expect(spawn).not.toHaveBeenCalled()
  expect(existsSync(codexHome)).toBe(false)
  // The same turn without tools reaches the process.
  await expect(run({})).rejects.toThrow('spawned')
  expect(startMcpServer).not.toHaveBeenCalled()
})

describe('parseCodexLogin', () => {
  it('accepts only a ChatGPT login', () => {
    expect(parseCodexLogin('Logged in using ChatGPT\n')).toEqual({ status: 'ready', plan: 'chatgpt' })
  })

  it.each(['Not logged in\n', 'Logged in using an API key - sk-proj-***\n'])('asks to sign in for %j', (output) => {
    expect(parseCodexLogin(output)).toEqual({ status: 'authentication_required', plan: null })
  })

  it('reports unexpected output, such as a missing CODEX_HOME, as unavailable', () => {
    expect(parseCodexLogin('Error loading configuration: CODEX_HOME points to "x", but that path does not exist'))
      .toEqual({ status: 'unavailable', plan: null })
  })
})
