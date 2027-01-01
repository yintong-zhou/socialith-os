import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { ensureWorkspace } from '../services/drafts'
import { openStore } from '../storage/store'
import type { PromptImage } from './sessions'

const spawn = vi.fn<(...args: unknown[]) => object>(() => { throw new Error('spawned') })
const startMcpServer = vi.fn()
const runCodexProtocol = vi.fn<(child: unknown, options: object) => Promise<string>>(async () => 'completed')
vi.mock('node:child_process', async (original) => ({ ...await original<typeof import('node:child_process')>(), spawn: (...args: unknown[]) => spawn(...args) }))
vi.mock('../mcp/http', () => ({ startMcpServer: () => startMcpServer() }))
vi.mock('./codex-protocol', async (original) => ({ ...await original<typeof import('./codex-protocol')>(), runCodexProtocol }))
const { parseCodexLogin, runWorkspaceCodexTurn } = await import('./codex')

it('runs without a workspace only when the turn has no MCP tools, and still verifies a given workspace', async ({ onTestFinished }) => {
  const folder = mkdtempSync(join(tmpdir(), 'socialith-codex-'))
  const store = openStore(folder, join(import.meta.dirname, '../../../drizzle'))
  onTestFinished(() => { store.close(); rmSync(folder, { recursive: true, force: true }) })
  const codexHome = join(folder, 'codex-home')
  const run = (input: { workspaceId?: string; mcpTools?: ['get_workspace']; images?: PromptImage[] }) =>
    runWorkspaceCodexTurn(store, { executable: join(folder, 'codex.exe'), codexHome }, { prompt: 'Hi', ...input }, { onText: () => {} })

  await expect(run({ mcpTools: ['get_workspace'] })).resolves.toBe('configuration_rejected')
  await expect(run({ workspaceId: crypto.randomUUID() })).rejects.toThrow('Workspace not found')
  await expect(run({ workspaceId: '' })).rejects.toThrow()
  expect(spawn).not.toHaveBeenCalled()
  expect(existsSync(codexHome)).toBe(false)
  // The same turn without tools reaches the process.
  await expect(run({})).rejects.toThrow('spawned')
  expect(startMcpServer).not.toHaveBeenCalled()

  // The input schema drops unknown keys, so images must be part of it.
  const images: PromptImage[] = [{ mime: 'image/jpeg', base64: 'AAAA' }]
  spawn.mockReturnValueOnce({})
  await expect(run({ images })).resolves.toBe('completed')
  expect(runCodexProtocol.mock.calls[0]![1]).toMatchObject({ prompt: 'Hi', images })
})

it('turns the image tool on only for an image turn without MCP tools, and removes only the copies of that turn', async ({ onTestFinished }) => {
  const folder = mkdtempSync(join(tmpdir(), 'socialith-codex-'))
  const store = openStore(folder, join(import.meta.dirname, '../../../drizzle'))
  onTestFinished(() => { store.close(); rmSync(folder, { recursive: true, force: true }) })
  const codexHome = join(folder, 'codex-home')
  const saved = (...path: string[]) => join(codexHome, 'generated_images', ...path)
  const write = (...path: string[]) => { mkdirSync(saved(...path.slice(0, -1)), { recursive: true }); writeFileSync(saved(...path), 'x') }
  spawn.mockReset().mockReturnValue({})
  const run = async (image: boolean, thread: string, mcpTools: ['get_workspace'] | [] = []) => {
    // A cancelled turn leaves its copy too.
    runCodexProtocol.mockImplementationOnce(async (_child, options) => { (options as { onThread: (id: string) => void }).onThread(thread); return 'cancelled' })
    const { id } = ensureWorkspace(store, 'Studio')
    const status = await runWorkspaceCodexTurn(store, { executable: join(folder, 'codex.exe'), codexHome }, { workspaceId: id, prompt: 'Hi', mcpTools },
      { onText: () => {}, ...(image && { image: { onImage: () => {} } }) })
    return { status, args: (spawn.mock.lastCall?.[1] as string[] | undefined)?.join(' ') }
  }

  expect(await run(true, 'thread-1', ['get_workspace'])).toEqual({ status: 'configuration_rejected', args: undefined })
  runCodexProtocol.mockReset()
  write('thread-1', 'image.png')
  write('thread-2', 'other.png')
  write('thread-3', 'image.png')
  write('thread-3', 'notes.txt')
  write('keep.png')
  write('..', 'profile.png')
  const text = await run(false, 'thread-1')
  expect(text.args).toContain('--disable image_generation')
  expect(text.args).not.toContain('--enable')
  expect(existsSync(saved('thread-1', 'image.png'))).toBe(true)
  const image = await run(true, 'thread-1')
  expect(image).toMatchObject({ status: 'cancelled', args: expect.stringContaining('--enable image_generation') })
  expect(image.args!.match(/--enable/g)).toHaveLength(1)
  expect(image.args).toContain('web_search="disabled"')
  await run(true, 'thread-3')
  // An ID that is no folder name reaches nothing, and a thread without images is fine.
  await run(true, '..')
  await run(true, 'thread-9')
  expect(readdirSync(saved(), { recursive: true }).map((path) => String(path).replaceAll('\\', '/')).sort())
    .toEqual(['keep.png', 'thread-2', 'thread-2/other.png', 'thread-3', 'thread-3/notes.txt'])
  expect(existsSync(join(codexHome, 'profile.png'))).toBe(true)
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
