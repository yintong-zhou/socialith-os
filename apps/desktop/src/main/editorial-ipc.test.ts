import type { IpcMainInvokeEvent } from 'electron'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'
import type { IpcHandlers } from './ipc'
import { archiveDraft, createDraft, ensureWorkspace, listArchivedDrafts } from './services/drafts'
import { openStore } from './storage/store'
import { registerEditorial } from './editorial-ipc'

vi.mock('electron', () => ({ app: {}, dialog: {} }))
vi.mock('./confirm', () => ({ confirmInApp: vi.fn() }))

it('lists and restores archived drafts only inside their workspace', async ({ onTestFinished }) => {
  const directory = mkdtempSync(join(tmpdir(), 'socialith-editorial-ipc-'))
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }))
  const store = openStore(directory, join(import.meta.dirname, '../../drizzle'))
  onTestFinished(() => store.close())
  const handlers = new Map<string, Parameters<IpcHandlers['handle']>[1]>()
  const origin = 'app://renderer'
  registerEditorial({ handle: (channel, handler) => { handlers.set(channel, handler) } }, [origin], store, () => null)
  const event = { senderFrame: { url: `${origin}/index.html`, parent: null } } as IpcMainInvokeEvent
  const call = async (channel: string, ...args: unknown[]): Promise<unknown> => handlers.get(channel)!(event, ...args)

  const { id: workspaceId } = ensureWorkspace(store, 'Synthetic workspace')
  const other = ensureWorkspace(store, 'Other workspace').id
  const { id: draftId } = createDraft(store, workspaceId, { caption: 'Synthetic caption' })
  archiveDraft(store, workspaceId, draftId)

  expect(await call(IPC.listArchivedDrafts, workspaceId)).toMatchObject({ ok: true, value: [{ id: draftId }] })
  expect(await call(IPC.listArchivedDrafts, other)).toEqual({ ok: true, value: [] })
  expect(await call(IPC.listArchivedDrafts, crypto.randomUUID())).toEqual({ ok: false, error: 'workspaceMissing' })
  await expect(call(IPC.listArchivedDrafts, 'not an id')).rejects.toThrow()

  expect(await call(IPC.restoreDraft, other, draftId)).toEqual({ ok: false, error: 'draftMissing' })
  expect(listArchivedDrafts(store, workspaceId)).toHaveLength(1)
  expect(await call(IPC.restoreDraft, workspaceId, draftId)).toMatchObject({ ok: true, value: { entry: { draftId, status: 'draft' }, slotTime: null } })
  expect(await call(IPC.listArchivedDrafts, workspaceId)).toEqual({ ok: true, value: [] })
})
