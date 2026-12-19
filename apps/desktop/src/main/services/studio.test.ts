import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { assetPath } from '../storage/assets'
import { openStore, type Store } from '../storage/store'
import { createDraft, ensureWorkspace, listDraftVersions, reviseDraft } from './drafts'
import { exportStudioPackage, prepareStudioPackage, readStudioLibrary, saveStudioTemplate } from './studio'
import { importStudioAsset, readStudioPreview } from './studio-media'

const migrations = join(import.meta.dirname, '../../../drizzle')
const firstPixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=', 'base64')
const secondPixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=', 'base64')
let directory: string
let store: Store

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'socialith-studio-'))
  store = openStore(join(directory, 'store'), migrations)
})

afterEach(() => {
  if (store.client.isOpen) store.close()
  rmSync(directory, { recursive: true, force: true })
})

function fixture(name: string, bytes: Buffer | string): string {
  const path = join(directory, name)
  writeFileSync(path, bytes)
  return path
}

it('keeps script and format when MCP edits a caption and detects a stale studio save', () => {
  const { id } = ensureWorkspace(store, 'Studio')
  const first = createDraft(store, id, { caption: 'Original', script: 'Opening shot', format: 'reel' })
  const agentEdit = reviseDraft(store, id, { draftId: first.id, caption: 'Agent revision' })
  expect(agentEdit.version).toMatchObject({ script: 'Opening shot', format: 'reel', number: 2 })
  expect(() => reviseDraft(store, id, { draftId: first.id, expectedVersionId: first.version.id, caption: 'Stale' }))
    .toThrow(expect.objectContaining({ code: 'CONFLICT' }))
  expect(listDraftVersions(store, id, first.id)).toEqual([agentEdit.version, first.version])
})

it('validates staged media and scopes templates and previews to one workspace', async () => {
  const { id } = ensureWorkspace(store, 'Studio')
  const { id: other } = ensureWorkspace(store, 'Other studio')
  const asset = await importStudioAsset(store, id, fixture('pixel.png', firstPixel))
  expect(await importStudioAsset(store, id, fixture('duplicate.png', firstPixel))).toEqual(asset)
  await expect(importStudioAsset(store, id, fixture('renamed.jpg', firstPixel))).rejects.toMatchObject({ code: 'unsupportedMedia' })
  await expect(importStudioAsset(store, id, fixture('text.png', 'not an image'))).rejects.toMatchObject({ code: 'unsupportedMedia' })
  expect(readStudioLibrary(store, id).assets).toHaveLength(1)
  expect((await readStudioPreview(store, id, asset.id)).bytes).toEqual(new Uint8Array(firstPixel))
  await expect(readStudioPreview(store, other, asset.id)).rejects.toMatchObject({ code: 'assetMissing' })

  const input = { name: 'Intro', caption: 'Caption', script: 'Script', format: 'reel' as const }
  const template = saveStudioTemplate(store, id, input)
  expect(readStudioLibrary(store, id).templates).toEqual([template])
  expect(readStudioLibrary(store, other).templates).toEqual([])
  expect(() => saveStudioTemplate(store, id, input)).toThrow(expect.objectContaining({ code: 'templateExists' }))
  expect(saveStudioTemplate(store, other, input).id).not.toBe(template.id)
})

it('exports the requested immutable version in order and leaves no partial package on failure', async () => {
  const { id } = ensureWorkspace(store, 'Studio')
  const { id: other } = ensureWorkspace(store, 'Other studio')
  const first = await importStudioAsset(store, id, fixture('first.png', firstPixel))
  const second = await importStudioAsset(store, id, fixture('second.png', secondPixel))
  const draft = createDraft(store, id, {
    caption: 'Saved caption', script: 'Saved script', format: 'carousel', assetIds: [second.id, first.id]
  })
  const edited = reviseDraft(store, id, { draftId: draft.id, format: 'reel', assetIds: [first.id], caption: 'Other revision' })
  await expect(prepareStudioPackage(store, id, draft.id, edited.version.id)).rejects.toMatchObject({ code: 'mediaForReel' })
  await expect(prepareStudioPackage(store, other, draft.id, draft.version.id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  const plan = await prepareStudioPackage(store, id, draft.id, draft.version.id)
  const parent = join(directory, 'exports')
  mkdirSync(parent)
  const { folder } = await exportStudioPackage(store, plan, parent)
  const manifest = JSON.parse(readFileSync(join(parent, folder, 'manifest.json'), 'utf8'))
  expect(manifest).toMatchObject({
    revision: 1, caption: 'Saved caption', script: 'Saved script', format: 'carousel',
    media: [
      { file: 'media/01.png', originalName: 'second.png', sha256: second.sha256 },
      { file: 'media/02.png', originalName: 'first.png', sha256: first.sha256 }
    ]
  })
  expect(readFileSync(join(parent, folder, 'media/01.png'))).toEqual(secondPixel)
  expect(readFileSync(join(parent, folder, 'media/02.png'))).toEqual(firstPixel)

  writeFileSync(assetPath(store, id, first.sha256), secondPixel)
  await expect(exportStudioPackage(store, plan, parent)).rejects.toMatchObject({ code: 'assetMissing' })
  expect(readdirSync(parent)).toEqual([folder])
})

it('opens a pre-Studio database and preserves its existing draft versions', () => {
  const oldMigrations = join(directory, 'old-migrations')
  mkdirSync(oldMigrations)
  for (const migration of readdirSync(migrations).filter((name) => name < '20261219')) {
    cpSync(join(migrations, migration), join(oldMigrations, migration), { recursive: true })
  }
  const data = join(directory, 'old-store')
  const old = openStore(data, oldMigrations)
  const { id } = ensureWorkspace(old, 'Existing')
  const existing = '9c6f97f1-0abf-4f4f-989f-14a25cf84eab'
  old.client.prepare('INSERT INTO contents (id, workspace_id, created_at) VALUES (?, ?, 1)').run(existing, id)
  old.client.prepare('INSERT INTO content_versions (id, content_id, workspace_id, number, caption, created_at) VALUES (?, ?, ?, 1, ?, 1)')
    .run('acca04ba-2f76-4422-8d0b-e9b11915952d', existing, id, 'Existing caption')
  old.close()

  const upgraded = openStore(data, migrations)
  try {
    expect(listDraftVersions(upgraded, id, existing)).toMatchObject([
      { number: 1, caption: 'Existing caption', script: '', format: null, assetIds: [] }
    ])
  } finally {
    upgraded.close()
  }
})
