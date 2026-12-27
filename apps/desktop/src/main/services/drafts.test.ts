import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asc, eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assets, contents, contentVersionAssets, contentVersions, uuidv7, workspaces } from '../storage/schema'
import { openStore, type Store } from '../storage/store'
import {
  archiveDraft, createDraft, draftCaptions, ensureWorkspace, getDraft, getWorkspace, listArchivedDrafts, listDrafts, restoreDraft, reviseDraft
} from './drafts'

let dataDir: string
let store: Store

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'socialith-drafts-'))
  store = openStore(dataDir, join(import.meta.dirname, '../../../drizzle'))
})

afterEach(() => {
  if (store?.client.isOpen) store.close()
  rmSync(dataDir, { recursive: true, force: true })
})

function addAsset(workspaceId: string, hashDigit: string): string {
  return store.db.insert(assets).values({
    workspaceId,
    sha256: hashDigit.repeat(64),
    size: 1,
    mime: 'image/png',
    origin: 'imported'
  }).returning({ id: assets.id }).get().id
}

describe('draft service', () => {
  it('resolves an exact workspace name and refuses ambiguity', () => {
    const workspace = ensureWorkspace(store, 'Studio')
    expect(ensureWorkspace(store, 'Studio')).toEqual(workspace)
    expect(getWorkspace(store, workspace.id)).toEqual(workspace)
    const lowercase = ensureWorkspace(store, 'studio')
    expect(lowercase.id).not.toBe(workspace.id)

    store.db.insert(workspaces).values({ name: 'Studio' }).run()
    expect(() => ensureWorkspace(store, 'Studio')).toThrow('Workspace name is ambiguous')
    expect(ensureWorkspace(store, 'studio')).toEqual(lowercase)
  })

  it('preserves earlier versions and copies only omitted fields into a new version', () => {
    const { id: workspaceId } = ensureWorkspace(store, 'Studio')
    const first = addAsset(workspaceId, 'a')
    const second = addAsset(workspaceId, 'b')
    const original = createDraft(store, workspaceId, { caption: 'Original', assetIds: [second, first] })
    const revised = reviseDraft(store, workspaceId, { draftId: original.id, caption: '' })
    expect(revised.version).toMatchObject({ number: 2, caption: '', assetIds: [second, first] })
    const cleared = reviseDraft(store, workspaceId, { draftId: original.id, assetIds: [] })
    expect(cleared.version).toMatchObject({ number: 3, caption: '', assetIds: [] })
    expect(getDraft(store, workspaceId, original.id)).toEqual(cleared)
    expect(listDrafts(store, workspaceId)).toEqual([cleared])

    const history = store.db.select().from(contentVersions).orderBy(asc(contentVersions.number)).all()
    expect(history.map(({ id, number, caption }) => ({ id, number, caption }))).toEqual([
      { id: original.version.id, number: 1, caption: 'Original' },
      { id: revised.version.id, number: 2, caption: '' },
      { id: cleared.version.id, number: 3, caption: '' }
    ])
    const originalLinks = store.db.select().from(contentVersionAssets)
      .where(eq(contentVersionAssets.versionId, original.version.id)).orderBy(asc(contentVersionAssets.position)).all()
    expect(originalLinks.map(({ assetId }) => assetId)).toEqual([second, first])
  })

  it('persists the platform, keeps it across revisions and rejects unsupported platforms', () => {
    const { id: workspaceId } = ensureWorkspace(store, 'Studio')
    const draft = createDraft(store, workspaceId, { platform: 'instagram', caption: 'Original', format: 'reel' })
    expect(draft.version).toMatchObject({ platform: 'instagram', format: 'reel' })
    const revised = reviseDraft(store, workspaceId, { draftId: draft.id, caption: 'Revised' })
    expect(revised.version).toMatchObject({ number: 2, platform: 'instagram', format: 'reel' })
    expect(getDraft(store, workspaceId, draft.id)).toEqual(revised)
    expect(createDraft(store, workspaceId, { caption: 'Default' }).version.platform).toBe('instagram')

    const invalid = expect.objectContaining({ code: 'INVALID_INPUT' })
    // @ts-expect-error unsupported platform
    expect(() => createDraft(store, workspaceId, { platform: 'tiktok', caption: 'x' })).toThrow(invalid)
    // @ts-expect-error unsupported platform
    expect(() => reviseDraft(store, workspaceId, { draftId: draft.id, platform: 'tiktok' })).toThrow(invalid)
  })

  it('reads a version stored without a platform as Instagram', () => {
    const { id: workspaceId } = ensureWorkspace(store, 'Studio')
    const draft = createDraft(store, workspaceId, { caption: 'Existing' })
    store.client.prepare('INSERT INTO content_versions (id, content_id, workspace_id, number, caption, created_at) VALUES (?, ?, ?, 2, ?, 1)')
      .run(uuidv7(), draft.id, workspaceId, 'Legacy row')
    expect(getDraft(store, workspaceId, draft.id).version).toMatchObject({ number: 2, platform: 'instagram', caption: 'Legacy row' })
  })

  it('returns the same errors for foreign and missing IDs and rolls back a failed creation', () => {
    const { id: workspaceId } = ensureWorkspace(store, 'Studio')
    const other = ensureWorkspace(store, 'Other')
    const foreignAssetId = addAsset(other.id, 'a')
    const foreignDraft = createDraft(store, other.id, { caption: 'Foreign' })

    for (const assetId of [foreignAssetId, uuidv7()]) {
      expect(() => createDraft(store, workspaceId, { caption: 'Invalid', assetIds: [assetId] }))
        .toThrow(expect.objectContaining({ code: 'INVALID_INPUT', message: 'Asset not found in workspace' }))
    }
    for (const draftId of [foreignDraft.id, uuidv7()]) {
      const missing = expect.objectContaining({ code: 'NOT_FOUND', message: 'Draft not found' })
      expect(() => getDraft(store, workspaceId, draftId)).toThrow(missing)
      expect(() => reviseDraft(store, workspaceId, { draftId, caption: 'Invalid' })).toThrow(missing)
      expect(() => archiveDraft(store, workspaceId, draftId)).toThrow(missing)
      expect(() => restoreDraft(store, workspaceId, draftId)).toThrow(missing)
    }
    expect(listDrafts(store, workspaceId)).toEqual([])
    expect(listDrafts(store, other.id)).toEqual([foreignDraft])
    expect(store.db.select({ id: contents.id }).from(contents).all()).toEqual([{ id: foreignDraft.id }])
  })

  it('lists archived drafts of the workspace, the last archived first, and restores one as it was', () => {
    const { id: workspaceId } = ensureWorkspace(store, 'Studio')
    const other = ensureWorkspace(store, 'Other')
    const first = createDraft(store, workspaceId, { caption: 'First' })
    const second = createDraft(store, workspaceId, { caption: 'Second' })
    const active = createDraft(store, workspaceId, { caption: 'Active' })
    const foreign = createDraft(store, other.id, { caption: 'Foreign' })
    const revised = reviseDraft(store, workspaceId, { draftId: first.id, caption: 'First, revised' })
    const time = vi.spyOn(Date, 'now')
    try {
      time.mockReturnValue(1_000)
      archiveDraft(store, workspaceId, second.id)
      archiveDraft(store, other.id, foreign.id)
      // Created before `second` but archived after it.
      time.mockReturnValue(2_000)
      archiveDraft(store, workspaceId, first.id)
    } finally {
      time.mockRestore()
    }

    const archived = listArchivedDrafts(store, workspaceId)
    expect(archived).toEqual([
      { ...revised, archivedAt: '1970-01-01T00:00:02.000Z' }, { ...second, archivedAt: '1970-01-01T00:00:01.000Z' }
    ])
    expect(draftCaptions(store, workspaceId, [first.id, active.id, foreign.id, workspaceId, first.id]))
      .toEqual(new Map([[active.id, 'Active'], [first.id, 'First, revised']]))
    expect(draftCaptions(store, workspaceId, [])).toEqual(new Map())

    expect(() => restoreDraft(store, workspaceId, foreign.id)).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }))
    expect(listArchivedDrafts(store, other.id).map(({ id }) => id)).toEqual([foreign.id])

    expect(restoreDraft(store, workspaceId, first.id)).toEqual(revised)
    expect(getDraft(store, workspaceId, first.id)).toEqual(revised)
    expect(restoreDraft(store, workspaceId, first.id)).toEqual(revised)
    expect(listArchivedDrafts(store, workspaceId)).toEqual([archived[1]])
    expect(listDrafts(store, workspaceId).map(({ id }) => id).sort()).toEqual([first.id, active.id].sort())
    expect(reviseDraft(store, workspaceId, { draftId: first.id, caption: 'Editable again' }).version.number).toBe(3)
  })

  it('enforces workspace scope in foreign keys and cascades a workspace deletion', () => {
    const { id: workspaceId } = ensureWorkspace(store, 'Studio')
    const other = ensureWorkspace(store, 'Other')
    const assetId = addAsset(workspaceId, 'a')
    const foreignAssetId = addAsset(other.id, 'b')
    const draft = createDraft(store, workspaceId, { caption: 'Original', assetIds: [assetId] })

    expect(() => store.db.insert(contentVersions).values({
      contentId: draft.id, workspaceId: other.id, number: 2, caption: 'Invalid'
    }).run()).toThrow()
    expect(() => store.db.insert(contentVersionAssets).values({
      versionId: draft.version.id, workspaceId, assetId: foreignAssetId, position: 1
    }).run()).toThrow()
    expect(() => store.db.insert(contentVersionAssets).values({
      versionId: draft.version.id, workspaceId: other.id, assetId: foreignAssetId, position: 1
    }).run()).toThrow()
    expect(() => store.db.delete(assets).where(eq(assets.id, assetId)).run()).toThrow()

    store.db.delete(workspaces).where(eq(workspaces.id, workspaceId)).run()
    expect(store.db.select().from(contents).all()).toEqual([])
    expect(store.db.select().from(contentVersions).all()).toEqual([])
    expect(store.db.select().from(contentVersionAssets).all()).toEqual([])
    expect(store.db.select({ id: assets.id }).from(assets).all()).toEqual([{ id: foreignAssetId }])
  })
})
