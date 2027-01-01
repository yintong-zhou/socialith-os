import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { accountInput } from '../../shared/accounts'
import { METRICS, type MetricValues } from '../../shared/publications'
import { auditAgent } from '../mcp/access'
import { assetPath } from '../storage/assets'
import { competitorComparisons, researchIdeas, runHistory } from '../storage/schema'
import { openStore, type Store } from '../storage/store'
import { ensureWorkspace } from './drafts'
import { decideEditorialReview, submitEditorialReview } from './editorial'
import { saveNicheBrief } from './niche-validation'
import { recordPublication, saveMetricSnapshot } from './publications'
import { savePlanSlot } from './plan-slots'
import { addReels } from './reels'
import { createStudioDraft, saveStudioTemplate } from './studio'
import { importStudioAsset } from './studio-media'
import { deleteWorkspace, listWorkspaces, removeAccount, renameWorkspace, saveAccount } from './workspaces'

// renameSync passes through, unless a test names a folder that Windows reports as in use.
const fsControl = vi.hoisted(() => ({ locked: null as string | null }))
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    renameSync: (from: string, to: string) => {
      if (fsControl.locked && String(from).includes(fsControl.locked)) throw Object.assign(new Error('Simulated lock'), { code: 'EPERM' })
      actual.renameSync(from, to)
    }
  }
})

const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=', 'base64')
const HOUR = 3_600_000
const approvedAt = Date.parse('2027-01-19T08:30:00Z')
const utc = (at: number) => ({ local: new Date(at).toISOString().slice(0, 16), timeZone: 'UTC' })
const code = (error: string) => expect.objectContaining({ code: error })
const account = (handle: string, focus = '') => ({ platform: 'instagram', handle, focus }) as const

let directory: string
let store: Store

beforeEach(() => {
  vi.useFakeTimers({ now: approvedAt, toFake: ['Date'] })
  directory = mkdtempSync(join(tmpdir(), 'socialith-workspaces-'))
  store = openStore(join(directory, 'store'), join(import.meta.dirname, '../../../drizzle'))
})

afterEach(() => {
  fsControl.locked = null
  vi.useRealTimers()
  if (store.client.isOpen) store.close()
  rmSync(directory, { recursive: true, force: true })
})

const accountsOf = (workspaceId: string) => listWorkspaces(store).find(({ id }) => id === workspaceId)!.accounts

/** Rows per table that belong to the workspace, for every table with a workspace_id. */
function rowsOf(workspaceId: string): Record<string, number> {
  const tables = store.client.prepare(`SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) c
    WHERE m.type = 'table' AND c.name = 'workspace_id' ORDER BY m.name`).all().map(({ name }) => String(name))
  return Object.fromEntries(tables.map((table) =>
    [table, Number(store.client.prepare(`SELECT count(*) n FROM "${table}" WHERE workspace_id = ?`).get(workspaceId)!['n'])]))
}

/** A workspace with at least one row in every table and a file in every folder. */
async function populated(name: string) {
  const { id: workspaceId } = ensureWorkspace(store, name)
  const file = join(directory, 'fixture.png')
  writeFileSync(file, pixel)
  const asset = await importStudioAsset(store, workspaceId, file)
  const idea = store.db.insert(researchIdeas).values({
    workspaceId, title: 'Idea', titleKey: 'idea', sourceUrl: '', sourceKey: '', niche: '', evidence: '', status: 'saved'
  }).returning().get()
  const fields = { platform: 'instagram', format: 'image', caption: 'Synthetic caption', script: '' } as const
  saveStudioTemplate(store, workspaceId, { name: 'Template', caption: '', script: '', format: null })
  const comparisonId = crypto.randomUUID()
  store.db.insert(competitorComparisons).values({ id: comparisonId, workspaceId, niche: 'Niche', competitors: [] }).run()
  store.db.insert(runHistory).values({
    id: crypto.randomUUID(), workspaceId, kind: 'render', outcome: 'completed', startedAt: approvedAt, durationMs: 1000, steps: []
  }).run()
  addReels(store, workspaceId, [{ account: 'northwind', usualViews: null, views: 1, hook: 'Opening', followers: null, permalink: null, publishedOn: null }])
  const format = { name: 'Format', description: 'Description', cadence: 'weekly' }
  saveNicheBrief(store, workspaceId, {
    niche: 'Niche', audience: 'Audience', positioning: 'Positioning', voice: 'Voice', pillars: ['A', 'B', 'C'], formats: [format, format, format], comparisonId
  })
  const slot = savePlanSlot(store, workspaceId, null, {
    planned: { local: '2027-01-19T09:30', timeZone: 'UTC' }, pillar: 'A', recurringFormat: 'Format', postType: 'image', angle: 'Angle', ideaId: idea.id
  })
  const draft = createStudioDraft(store, workspaceId, { ...fields, assetIds: [asset.id] }, idea.id, slot.id)
  saveAccount(store, workspaceId, null, account('northwind'))
  const accountId = accountsOf(workspaceId)[0]!.id
  const ref = { draftId: draft.id, versionId: draft.version.id }
  const reviewId = (await submitEditorialReview(store, workspaceId, ref, null, accountId)).entry.review!.id
  await decideEditorialReview(store, workspaceId, { ...ref, reviewId }, 'approved', async () => true)
  const publishedAt = approvedAt + HOUR
  const { publications } = recordPublication(store, workspaceId, {
    reviewId, permalink: 'https://www.instagram.com/p/Synthetic01/', publishedAt: utc(publishedAt), boosted: false, accountId
  }, publishedAt)
  saveMetricSnapshot(store, workspaceId, {
    publicationId: publications[0]!.id, window: 'h24', readAt: utc(publishedAt + 24 * HOUR), note: '',
    metrics: Object.fromEntries(METRICS.map((metric) => [metric, { quality: 'actual', value: 1 }])) as MetricValues
  }, publishedAt + 24 * HOUR)
  auditAgent(store.db, workspaceId, 'client', 'get_workspace', 'succeeded')
  const claude = join(store.dataDir, 'claude-sessions', workspaceId)
  mkdirSync(claude, { recursive: true })
  writeFileSync(join(claude, 'notes.md'), 'Synthetic')
  return { workspaceId, media: assetPath(store, workspaceId, asset.sha256), claude }
}

it('renames a workspace and refuses a name that is taken', () => {
  const { id } = ensureWorkspace(store, 'First')
  ensureWorkspace(store, 'Second')
  expect(() => renameWorkspace(store, id, 'Second')).toThrow(code('workspaceNameTaken'))
  renameWorkspace(store, id, 'First')
  renameWorkspace(store, id, 'Renamed')
  expect(listWorkspaces(store).map(({ name }) => name)).toEqual(['Renamed', 'Second'])
  expect(() => renameWorkspace(store, crypto.randomUUID(), 'Missing')).toThrow(code('NOT_FOUND'))
})

it('deletes everything a workspace owns, keeps its audit trail and does not touch the others', async () => {
  const doomed = await populated('Doomed')
  const kept = await populated('Kept')
  const before = rowsOf(kept.workspaceId)
  // Guards the fixture: a new workspace table must be covered here.
  expect(Object.entries(before).filter(([, rows]) => rows === 0)).toEqual([])

  deleteWorkspace(store, doomed.workspaceId)

  const left = Object.entries(rowsOf(doomed.workspaceId)).filter(([, rows]) => rows > 0)
  expect(left).toEqual([['agent_audit_events', 1]])
  expect(store.client.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  expect(existsSync(join(store.dataDir, 'workspaces', doomed.workspaceId))).toBe(false)
  expect(existsSync(doomed.claude)).toBe(false)
  expect(readdirSync(join(store.dataDir, 'tmp'))).toEqual([])

  expect(listWorkspaces(store).map(({ name }) => name)).toEqual(['Kept'])
  expect(rowsOf(kept.workspaceId)).toEqual(before)
  expect(existsSync(kept.media) && existsSync(kept.claude)).toBe(true)
  expect(() => deleteWorkspace(store, doomed.workspaceId)).toThrow(code('NOT_FOUND'))
})

it('deletes nothing when a folder is in use', async () => {
  const { workspaceId, media, claude } = await populated('Busy')
  const before = rowsOf(workspaceId)
  // The second folder fails, so the first one has to come back.
  fsControl.locked = 'claude-sessions'
  expect(() => deleteWorkspace(store, workspaceId)).toThrow(code('workspaceInUse'))
  expect(rowsOf(workspaceId)).toEqual(before)
  expect(existsSync(media) && existsSync(claude)).toBe(true)

  fsControl.locked = null
  deleteWorkspace(store, workspaceId)
  expect(listWorkspaces(store)).toEqual([])
})

it('manages several accounts per workspace', () => {
  const { id } = ensureWorkspace(store, 'First')
  const other = ensureWorkspace(store, 'Second').id
  saveAccount(store, id, null, account('northwind', 'Main'))
  saveAccount(store, id, null, account('behind.the_scenes'))
  // The same account can belong to two workspaces: they are independent.
  saveAccount(store, other, null, account('northwind'))
  expect(accountsOf(id)).toMatchObject([{ handle: 'behind.the_scenes', focus: '' }, { handle: 'northwind', focus: 'Main', platform: 'instagram' }])

  const [scenes, main] = accountsOf(id)
  expect(() => saveAccount(store, id, null, account('northwind'))).toThrow(code('accountExists'))
  expect(() => saveAccount(store, id, scenes!.id, account('northwind'))).toThrow(code('accountExists'))
  expect(() => saveAccount(store, other, main!.id, account('stolen'))).toThrow(code('accountMissing'))
  expect(() => removeAccount(store, other, main!.id)).toThrow(code('accountMissing'))
  saveAccount(store, id, main!.id, account('northwind', 'New role'))
  removeAccount(store, id, scenes!.id)
  expect(accountsOf(id)).toMatchObject([{ id: main!.id, handle: 'northwind', focus: 'New role' }])
  expect(accountsOf(other)).toHaveLength(1)
})

it('normalizes a username and refuses anything else', () => {
  const read = (handle: string) => accountInput.safeParse({ ...account(handle), focus: ' Role ' })
  expect(read(' @North.Wind_1 ').data).toEqual({ platform: 'instagram', handle: 'north.wind_1', focus: 'Role' })
  for (const handle of ['', '@', 'two words', '.start', 'end.', 'two..dots', 'a'.repeat(31), 'https://www.instagram.com/x']) {
    expect(read(handle).success, handle).toBe(false)
  }
})
