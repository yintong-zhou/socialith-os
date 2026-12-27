import { clipboard, type IpcMainInvokeEvent } from 'electron'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'
import type { IpcHandlers } from './ipc'
import { createDraft, ensureWorkspace, listArchivedDrafts } from './services/drafts'
import { decideEditorialReview, submitEditorialReview } from './services/editorial'
import { importStudioAsset } from './services/studio-media'
import { openStore } from './storage/store'
import { registerEditorial } from './editorial-ipc'

vi.mock('electron', () => ({ app: {}, dialog: {}, clipboard: { writeText: vi.fn() } }))
vi.mock('./confirm', () => ({ confirmInApp: vi.fn() }))

function setup(onTestFinished: (done: () => void) => void) {
  const directory = mkdtempSync(join(tmpdir(), 'socialith-editorial-ipc-'))
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }))
  const store = openStore(directory, join(import.meta.dirname, '../../drizzle'))
  onTestFinished(() => store.close())
  const handlers = new Map<string, Parameters<IpcHandlers['handle']>[1]>()
  const origin = 'app://renderer'
  registerEditorial({ handle: (channel, handler) => { handlers.set(channel, handler) } }, [origin], store, () => null)
  const event = { senderFrame: { url: `${origin}/index.html`, parent: null } } as IpcMainInvokeEvent
  const call = async (channel: string, ...args: unknown[]): Promise<unknown> => handlers.get(channel)!(event, ...args)

  return { directory, store, call }
}

it('lists and restores archived drafts only inside their workspace', async ({ onTestFinished }) => {
  const { store, call } = setup(onTestFinished)
  const { id: workspaceId } = ensureWorkspace(store, 'Synthetic workspace')
  const other = ensureWorkspace(store, 'Other workspace').id
  const { id: draftId } = createDraft(store, workspaceId, { caption: 'Synthetic caption' })

  expect(await call(IPC.archiveDraft, other, draftId)).toEqual({ ok: false, error: 'draftMissing' })
  await expect(call(IPC.archiveDraft, workspaceId, 'not an id')).rejects.toThrow()
  expect(listArchivedDrafts(store, workspaceId)).toEqual([])
  expect(await call(IPC.archiveDraft, workspaceId, draftId)).toEqual({ ok: true, value: true })

  expect(await call(IPC.listArchivedDrafts, workspaceId)).toMatchObject({ ok: true, value: [{ id: draftId }] })
  expect(await call(IPC.listArchivedDrafts, other)).toEqual({ ok: true, value: [] })
  expect(await call(IPC.listArchivedDrafts, crypto.randomUUID())).toEqual({ ok: false, error: 'workspaceMissing' })
  await expect(call(IPC.listArchivedDrafts, 'not an id')).rejects.toThrow()

  expect(await call(IPC.restoreDraft, other, draftId)).toEqual({ ok: false, error: 'draftMissing' })
  expect(listArchivedDrafts(store, workspaceId)).toHaveLength(1)
  expect(await call(IPC.restoreDraft, workspaceId, draftId)).toMatchObject({ ok: true, value: { entry: { draftId, status: 'draft' }, slotTime: null } })
  expect(await call(IPC.listArchivedDrafts, workspaceId)).toEqual({ ok: true, value: [] })
})

it('copies the caption and keeps the approval through archive and restore', async ({ onTestFinished }) => {
  const { directory, store, call } = setup(onTestFinished)
  const { id: workspaceId } = ensureWorkspace(store, 'Synthetic workspace')
  const file = join(directory, 'fixture.png')
  writeFileSync(file, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=', 'base64'))
  const asset = await importStudioAsset(store, workspaceId, file)
  const caption = 'Synthetic caption\n\n#synthetic'
  const { id: draftId, version } = createDraft(store, workspaceId, { format: 'image', assetIds: [asset.id], caption })
  const draft = { draftId, versionId: version.id }
  const ref = { ...draft, reviewId: (await submitEditorialReview(store, workspaceId, draft, null)).entry.review!.id }

  expect(await call(IPC.copyApprovedCaption, workspaceId, ref)).toEqual({ ok: false, error: 'approvalRequired' })
  await decideEditorialReview(store, workspaceId, ref, 'approved', async () => true)
  expect(await call(IPC.archiveDraft, workspaceId, draftId)).toEqual({ ok: true, value: true })
  expect(await call(IPC.copyApprovedCaption, workspaceId, ref)).toEqual({ ok: false, error: 'draftArchived' })
  expect(clipboard.writeText).not.toHaveBeenCalled()
  expect(await call(IPC.restoreDraft, workspaceId, draftId)).toMatchObject({ ok: true, value: { entry: { status: 'approved', review: { id: ref.reviewId } } } })
  expect(await call(IPC.copyApprovedCaption, workspaceId, ref)).toEqual({ ok: true, value: true })
  expect(vi.mocked(clipboard.writeText).mock.calls).toEqual([[caption]])
})
