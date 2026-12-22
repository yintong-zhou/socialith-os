import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'

const showMessageBox = vi.fn()
vi.mock('electron', () => ({ app: {}, clipboard: {}, dialog: { showMessageBox: (...args: unknown[]) => showMessageBox(...args) } }))
const { createMcpSettings } = await import('./mcp/settings')
const { ensureWorkspace } = await import('./services/drafts')
const { openStore } = await import('./storage/store')
const { registerWorkspaces } = await import('./workspaces-ipc')

const origin = 'app://renderer'
const event = { senderFrame: { url: origin + '/index.html', parent: null } }
let folder: string
let store: ReturnType<typeof openStore>
let mcp: ReturnType<typeof createMcpSettings>
let focused: object | null
const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>()
const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!(event, ...args)

beforeEach(() => {
  vi.clearAllMocks()
  folder = mkdtempSync(join(tmpdir(), 'socialith-workspaces-ipc-'))
  store = openStore(folder, join(import.meta.dirname, '../../drizzle'))
  mcp = createMcpSettings(store)
  focused = {}
  registerWorkspaces({ handle: (channel, listener) => { handlers.set(channel, listener as never) } }, [origin], store, mcp, () => focused as never)
})

afterEach(async () => {
  await mcp.shutdown()
  store.close()
  rmSync(folder, { recursive: true, force: true })
})

it('deletes a workspace only after the operator confirms, and stops the MCP listener that serves it', async () => {
  const doomed = ensureWorkspace(store, 'Doomed').id
  const kept = ensureWorkspace(store, 'Kept').id
  const token = 'synthetic-token-synthetic-token-0000'
  const listen = (id: string) => mcp.changeListener(id, { workspaceName: '', token, port: 0, tools: [] })
  await listen(doomed)

  // Declined, or no window to ask in.
  showMessageBox.mockResolvedValue({ response: 0 })
  expect(await call(IPC.deleteWorkspace, doomed, 'it')).toEqual({ ok: true, value: null })
  expect(showMessageBox).toHaveBeenCalledWith(focused, expect.objectContaining({ message: 'Eliminare il workspace Doomed?', defaultId: 0, cancelId: 0 }))
  showMessageBox.mockResolvedValue({ response: 1 })
  focused = null
  expect(await call(IPC.deleteWorkspace, doomed, 'en')).toEqual({ ok: true, value: null })
  expect(mcp.inspect()).toMatchObject({ workspaces: [{ id: doomed }, { id: kept }], listener: { workspaceId: doomed } })

  focused = {}
  expect(await call(IPC.deleteWorkspace, doomed, 'en')).toEqual({ ok: true, value: [{ id: kept, name: 'Kept', accounts: [] }] })
  expect(mcp.inspect().listener).toBeNull()

  // A listener that serves another workspace keeps running.
  await listen(kept)
  const other = ensureWorkspace(store, 'Other').id
  await call(IPC.deleteWorkspace, other, 'en')
  expect(mcp.inspect().listener).toMatchObject({ workspaceId: kept })
  expect(await call(IPC.deleteWorkspace, other, 'en')).toEqual({ ok: false, error: 'workspaceMissing' })
})

it('returns the new list after a change, and a code when it is refused', async () => {
  const { id } = ensureWorkspace(store, 'First')
  ensureWorkspace(store, 'Second')
  expect(await call(IPC.renameWorkspace, id, ' Second ')).toEqual({ ok: false, error: 'workspaceNameTaken' })
  expect(await call(IPC.renameWorkspace, id, 'Renamed')).toMatchObject({ ok: true, value: [{ name: 'Renamed' }, { name: 'Second' }] })
  const input = { platform: 'instagram', handle: '@NorthWind', focus: '' }
  expect(await call(IPC.saveAccount, id, null, input)).toMatchObject({ ok: true, value: [{ accounts: [{ handle: 'northwind' }] }, { accounts: [] }] })
  expect(await call(IPC.saveAccount, id, null, input)).toEqual({ ok: false, error: 'accountExists' })
  await expect(call(IPC.saveAccount, id, null, { ...input, password: 'secret' })).rejects.toThrow('Invalid request')
})
