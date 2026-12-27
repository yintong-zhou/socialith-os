import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { METRICS, type MetricValues, type SnapshotInput } from '../../shared/publications'
import { metricValues } from '../storage/schema'
import { openStore, type Store } from '../storage/store'
import { archiveDraft, createDraft, ensureWorkspace, restoreDraft, reviseDraft } from './drafts'
import { decideEditorialReview, listEditorialCalendar, readEditorialDetail, submitEditorialReview } from './editorial'
import { listPublications, recordPublication, removePublication, saveMetricSnapshot, setPublicationAccount, setPublicationBoosted } from './publications'
import { listWorkspaces, removeAccount, saveAccount } from './workspaces'
import { importStudioAsset } from './studio-media'

const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=', 'base64')
const HOUR = 3_600_000
const approvedAt = Date.parse('2027-01-19T08:30:40Z')
const publishedAt = Date.parse('2027-01-19T10:00:00Z')
const after = (hours: number) => publishedAt + hours * HOUR
const utc = (at: number) => ({ local: new Date(at).toISOString().slice(0, 16), timeZone: 'UTC' })
const code = (error: string) => expect.objectContaining({ code: error })
const permalink = 'https://www.instagram.com/p/Synthetic01/'

let directory: string
let store: Store

beforeEach(() => {
  vi.useFakeTimers({ now: approvedAt, toFake: ['Date'] })
  directory = mkdtempSync(join(tmpdir(), 'socialith-publications-'))
  store = openStore(join(directory, 'store'), join(import.meta.dirname, '../../../drizzle'))
})

afterEach(() => {
  vi.useRealTimers()
  if (store.client.isOpen) store.close()
  rmSync(directory, { recursive: true, force: true })
})

async function setup(name = 'Publications test workspace', decision: 'approved' | 'changesRequested' | null = 'approved') {
  const { id: workspaceId } = ensureWorkspace(store, name)
  const path = join(directory, 'fixture.png')
  writeFileSync(path, pixel)
  const asset = await importStudioAsset(store, workspaceId, path)
  const draft = createDraft(store, workspaceId, { format: 'image', assetIds: [asset.id], caption: 'Synthetic caption' })
  const ref = { draftId: draft.id, versionId: draft.version.id }
  const reviewId = (await submitEditorialReview(store, workspaceId, ref, null)).entry.review!.id
  if (decision) await decideEditorialReview(store, workspaceId, { ...ref, reviewId }, decision, async () => true)
  const input = { reviewId, permalink, publishedAt: utc(publishedAt), boosted: false }
  return { workspaceId, draftId: draft.id, reviewId, input }
}

async function published() {
  const { workspaceId, input } = await setup()
  const id = recordPublication(store, workspaceId, input, after(1)).publications[0]!.id
  return { workspaceId, id }
}

const all = (value: MetricValues['reach']) => Object.fromEntries(METRICS.map((metric) => [metric, value])) as MetricValues
const reading = (publicationId: string, at: number, likes = 5): SnapshotInput => ({
  publicationId, window: 'h24', readAt: utc(at), note: '',
  metrics: { ...all({ quality: 'actual', value: 10 }), likes: { quality: 'actual', value: likes }, follows: { quality: 'missing', reason: 'belowMinimum' } }
})
const missed = (publicationId: string): SnapshotInput => ({
  publicationId, window: 'h24', readAt: null, note: 'Late reading: reach 90', metrics: all({ quality: 'missing', reason: 'snapshotMissed' })
})

it('records an approved version as published and shows it in the calendar', async () => {
  const { workspaceId, draftId, reviewId, input } = await setup()
  const library = recordPublication(store, workspaceId, input, after(1))
  expect(library.publications).toMatchObject([{
    reviewId, draftId, revision: 1, caption: 'Synthetic caption', format: 'image', permalink, publishedAt, timeZone: 'UTC', boosted: false,
    snapshots: { h24: [], h72: [], d7: [] }
  }])
  expect(library.approved).toMatchObject([{ reviewId, recorded: true }])
  expect(listEditorialCalendar(store, workspaceId)[0]?.status).toBe('published')
  expect(readEditorialDetail(store, workspaceId, draftId).entry.status).toBe('published')
})

it.each([null, 'changesRequested'] as const)('refuses a version whose review is %s', async (decision) => {
  const { workspaceId, input } = await setup('Unapproved', decision)
  expect(() => recordPublication(store, workspaceId, input, after(1))).toThrow(code('approvalRequired'))
  expect(listPublications(store, workspaceId)).toEqual({ publications: [], approved: [] })
})

it('still records the live post after the draft was edited and archived', async () => {
  const { workspaceId, draftId, input } = await setup()
  reviseDraft(store, workspaceId, { draftId, caption: 'Edited after publishing' })
  archiveDraft(store, workspaceId, draftId)
  expect(recordPublication(store, workspaceId, input, after(1)).publications).toMatchObject([{ revision: 1, caption: 'Synthetic caption' }])
})

it('keeps a live version published when its planned time changes, and frees the draft with a new revision', async () => {
  const { workspaceId, draftId, reviewId, input } = await setup()
  const status = () => [listEditorialCalendar(store, workspaceId)[0]!.status, readEditorialDetail(store, workspaceId, draftId).entry.status]
  const ref = { draftId, versionId: readEditorialDetail(store, workspaceId, draftId).version.id }
  const plan = async (local: string) => (await submitEditorialReview(store, workspaceId, ref, { local, timeZone: 'UTC' })).entry.review!.id

  // A second approval supersedes the first one, and the post is recorded on the superseded review.
  const second = await plan('2027-01-20T09:00')
  await decideEditorialReview(store, workspaceId, { ...ref, reviewId: second }, 'approved', async () => true)
  recordPublication(store, workspaceId, { ...input, reviewId }, after(1))
  expect(status()).toEqual(['published', 'published'])
  // A new review of the live version is pending.
  await plan('2027-01-21T09:00')
  expect(status()).toEqual(['published', 'published'])

  reviseDraft(store, workspaceId, { draftId, caption: 'New revision' })
  expect(status()).toEqual(['draft', 'draft'])
})

it('keeps showing the live version after an edit, until the next one is live too or the record is removed', async () => {
  const { workspaceId, draftId, input } = await setup()
  const entry = () => {
    const [listed] = listEditorialCalendar(store, workspaceId)
    expect(readEditorialDetail(store, workspaceId, draftId).entry).toEqual(listed)
    return listed!
  }
  const first = recordPublication(store, workspaceId, input, after(1)).publications[0]!.id
  expect(entry()).toMatchObject({ status: 'published', publishedBefore: null, time: { at: publishedAt, timeZone: 'UTC' } })

  const live = { revision: 1, at: publishedAt, timeZone: 'UTC' }
  const { version } = reviseDraft(store, workspaceId, { draftId, caption: 'Second version' })
  expect(entry()).toMatchObject({ status: 'draft', publishedBefore: live })
  const ref = { draftId, versionId: version.id }
  const reviewId = (await submitEditorialReview(store, workspaceId, ref, null)).entry.review!.id
  expect(entry()).toMatchObject({ status: 'inReview', publishedBefore: live })
  await decideEditorialReview(store, workspaceId, { ...ref, reviewId }, 'approved', async () => true)
  expect(entry()).toMatchObject({ status: 'approved', publishedBefore: live })

  const again = { ...input, reviewId, permalink: 'https://www.instagram.com/p/Synthetic02/', publishedAt: utc(after(2)) }
  recordPublication(store, workspaceId, again, after(3))
  expect(entry()).toMatchObject({ status: 'published', publishedBefore: live })
  // The newest of the earlier versions.
  reviseDraft(store, workspaceId, { draftId, caption: 'Third version' })
  expect(entry()).toMatchObject({ status: 'draft', publishedBefore: { revision: 2, at: after(2) } })

  for (const { id } of listPublications(store, workspaceId).publications) if (id !== first) removePublication(store, workspaceId, id)
  expect(entry().publishedBefore).toEqual(live)
  removePublication(store, workspaceId, first)
  expect(entry().publishedBefore).toBeNull()
})

it('shows a published post on the day it went out, and gives that plan to no later version', async () => {
  const { workspaceId, draftId, input } = await setup()
  const entry = () => listEditorialCalendar(store, workspaceId)[0]!
  const ref = { draftId, versionId: entry().versionId }
  const planned = { local: '2027-01-25T09:00', timeZone: 'Europe/Rome' }
  const reviewId = (await submitEditorialReview(store, workspaceId, ref, planned)).entry.review!.id
  await decideEditorialReview(store, workspaceId, { ...ref, reviewId }, 'approved', async () => true)
  expect(entry().time).toEqual({ at: Date.parse('2027-01-25T08:00:00Z'), timeZone: 'Europe/Rome' })
  recordPublication(store, workspaceId, { ...input, reviewId }, after(1))
  expect(entry()).toMatchObject({ status: 'published', time: { at: publishedAt, timeZone: 'UTC' } })
  reviseDraft(store, workspaceId, { draftId, caption: 'Edited after it went out' })
  expect(entry()).toMatchObject({ status: 'draft', time: null, publishedBefore: { at: publishedAt } })
})

it('restores an archived published post as published, without a new review', async () => {
  const { workspaceId, draftId, input } = await setup()
  recordPublication(store, workspaceId, input, after(1))
  const before = readEditorialDetail(store, workspaceId, draftId)
  archiveDraft(store, workspaceId, draftId)
  restoreDraft(store, workspaceId, draftId)
  expect(before).toMatchObject({ entry: { status: 'published' }, history: [{ revision: 1 }] })
  expect(readEditorialDetail(store, workspaceId, draftId)).toEqual(before)
})

it('refuses a time before the approval or in the future, but accepts the minute of the approval', async () => {
  const { workspaceId, input } = await setup()
  const record = (at: number, now: number) => recordPublication(store, workspaceId, { ...input, publishedAt: utc(at) }, now)
  expect(() => record(approvedAt - 60_000, after(1))).toThrow(code('publishedTimeInvalid'))
  expect(() => record(publishedAt, publishedAt - 1)).toThrow(code('publishedTimeInvalid'))
  expect(record(approvedAt, approvedAt).publications).toHaveLength(1)
})

it('refuses an invalid address and the same post twice in a workspace', async () => {
  const { workspaceId, input } = await setup()
  expect(() => recordPublication(store, workspaceId, { ...input, permalink: 'https://example.org/p/Synthetic01/' }, after(1))).toThrow(code('permalinkInvalid'))
  recordPublication(store, workspaceId, input, after(1))
  expect(() => recordPublication(store, workspaceId, { ...input, permalink: 'https://instagram.com/reel/Synthetic01?igsh=x' }, after(1)))
    .toThrow(code('permalinkTaken'))
  expect(listPublications(store, workspaceId).publications).toHaveLength(1)
})

it('keeps workspaces apart for every operation', async () => {
  const { workspaceId, id } = await published()
  const other = await setup('Other workspace')
  expect(listPublications(store, other.workspaceId).publications).toEqual([])
  const { reviewId } = listPublications(store, workspaceId).publications[0]!
  expect(() => recordPublication(store, other.workspaceId, { ...other.input, reviewId }, after(1))).toThrow(code('approvalRequired'))
  expect(() => saveMetricSnapshot(store, other.workspaceId, reading(id, after(24)), after(24))).toThrow(code('publicationMissing'))
  expect(() => setPublicationBoosted(store, other.workspaceId, id, true)).toThrow(code('publicationMissing'))
  expect(() => removePublication(store, other.workspaceId, id)).toThrow(code('publicationMissing'))
  // Two workspaces are two accounts, so the unique address is scoped too.
  expect(recordPublication(store, other.workspaceId, other.input, after(1)).publications).toHaveLength(1)
})

it('stores a reading with its quality and reasons, and keeps the values a correction replaces', async () => {
  const { workspaceId, id } = await published()
  saveMetricSnapshot(store, workspaceId, reading(id, after(24), 5), after(24))
  const { snapshots } = saveMetricSnapshot(store, workspaceId, { ...reading(id, after(24), 7), note: 'Typing mistake' }, after(48)).publications[0]!
  expect(snapshots.h24).toMatchObject([
    { readAt: after(24), source: 'manual', note: 'Typing mistake', metrics: { likes: { quality: 'actual', value: 7 }, follows: { quality: 'missing', reason: 'belowMinimum' } } },
    { readAt: after(24), note: '', metrics: { likes: { quality: 'actual', value: 5 } } }
  ])
  expect(snapshots.h72).toEqual([])
})

it('refuses a reading outside its window or in the future', async () => {
  const { workspaceId, id } = await published()
  const save = (at: number, now: number) => saveMetricSnapshot(store, workspaceId, reading(id, at), now)
  expect(() => save(after(21), after(30))).toThrow(code('snapshotOutsideWindow'))
  expect(() => save(after(27), after(30))).toThrow(code('snapshotOutsideWindow'))
  expect(() => save(after(24), after(23))).toThrow(code('snapshotOutsideWindow'))
  expect(save(after(22), after(30)).publications[0]!.snapshots.h24).toHaveLength(1)
  expect(save(after(26), after(30)).publications[0]!.snapshots.h24).toHaveLength(2)
})

it('records a missed snapshot without numbers, only once its window has closed', async () => {
  const { workspaceId, id } = await published()
  expect(() => saveMetricSnapshot(store, workspaceId, missed(id), after(26))).toThrow(code('snapshotStillOpen'))
  const [snapshot] = saveMetricSnapshot(store, workspaceId, missed(id), after(27)).publications[0]!.snapshots.h24
  expect(snapshot).toMatchObject({ readAt: null, note: 'Late reading: reach 90', metrics: { reach: { quality: 'missing', reason: 'snapshotMissed' } } })
})

it('has a database that refuses a missing value stored as a number', async () => {
  const { workspaceId, id } = await published()
  const [snapshot] = saveMetricSnapshot(store, workspaceId, missed(id), after(27)).publications[0]!.snapshots.h24
  const set = (values: Partial<typeof metricValues.$inferInsert>) => () => store.db.update(metricValues).set(values).run()
  expect(snapshot).toBeDefined()
  expect(set({ value: 0 })).toThrow()
  expect(set({ quality: 'actual', reason: null })).toThrow()
  expect(set({ reason: null })).toThrow()
})

it('removes a record entered by mistake, but never one that has metrics', async () => {
  const { workspaceId, id } = await published()
  expect(setPublicationBoosted(store, workspaceId, id, true).publications[0]?.boosted).toBe(true)
  expect(removePublication(store, workspaceId, id).publications).toEqual([])
  expect(listEditorialCalendar(store, workspaceId)[0]?.status).toBe('approved')
  const { reviewId } = listPublications(store, workspaceId).approved[0]!
  const again = recordPublication(store, workspaceId, { reviewId, permalink, publishedAt: utc(publishedAt), boosted: false }, after(1)).publications[0]!.id
  saveMetricSnapshot(store, workspaceId, reading(again, after(24)), after(24))
  expect(() => removePublication(store, workspaceId, again)).toThrow(code('publicationHasMetrics'))
})

it('suggests the account the version was approved for, and stays published when it is renamed', async () => {
  const { workspaceId, draftId } = await setup('Accounts workspace', null)
  const rename = (accountId: string | null, handle: string) => saveAccount(store, workspaceId, accountId, { platform: 'instagram', handle, focus: '' })
  rename(null, 'first')
  const accountId = listWorkspaces(store).find(({ id }) => id === workspaceId)!.accounts[0]!.id
  const ref = { draftId, versionId: readEditorialDetail(store, workspaceId, draftId).version.id }
  const reviewId = (await submitEditorialReview(store, workspaceId, ref, null, accountId)).entry.review!.id
  await decideEditorialReview(store, workspaceId, { ...ref, reviewId }, 'approved', async () => true)
  expect(listPublications(store, workspaceId).approved).toMatchObject([{ reviewId, accountId }])
  recordPublication(store, workspaceId, { reviewId, permalink, publishedAt: utc(publishedAt), boosted: false, accountId }, after(1))
  rename(accountId, 'second')
  expect(listEditorialCalendar(store, workspaceId)).toMatchObject([{ status: 'published', review: { id: reviewId } }])
  expect(listPublications(store, workspaceId).publications).toMatchObject([{ accountId }])
})

it('attributes posts to accounts of the same workspace and keeps their metrics when the account is removed', async () => {
  const { workspaceId, input } = await setup()
  const other = ensureWorkspace(store, 'Other workspace').id
  const add = (workspace: string, handle: string) => {
    saveAccount(store, workspace, null, { platform: 'instagram', handle, focus: '' })
    return listWorkspaces(store).find(({ id }) => id === workspace)!.accounts.find((account) => account.handle === handle)!.id
  }
  const [first, second, foreign] = [add(workspaceId, 'first'), add(workspaceId, 'second'), add(other, 'foreign')]

  expect(() => recordPublication(store, workspaceId, { ...input, accountId: foreign }, after(1))).toThrow(code('accountMissing'))
  expect(listPublications(store, workspaceId).publications).toEqual([])

  const [post] = recordPublication(store, workspaceId, { ...input, accountId: first }, after(1)).publications
  expect(post).toMatchObject({ accountId: first })
  expect(() => setPublicationAccount(store, workspaceId, post!.id, foreign)).toThrow(code('accountMissing'))
  expect(() => setPublicationAccount(store, other, post!.id, foreign)).toThrow(code('publicationMissing'))
  // The database refuses the link too, not only the service (SECURITY T12).
  expect(() => store.client.prepare('UPDATE publication_accounts SET account_id = ?').run(foreign)).toThrow(/FOREIGN KEY/)
  expect(setPublicationAccount(store, workspaceId, post!.id, null).publications).toMatchObject([{ accountId: null }])
  expect(setPublicationAccount(store, workspaceId, post!.id, second).publications).toMatchObject([{ accountId: second }])

  const { snapshots } = saveMetricSnapshot(store, workspaceId, reading(post!.id, after(24)), after(25)).publications[0]!
  removeAccount(store, workspaceId, second)
  expect(listPublications(store, workspaceId).publications).toMatchObject([{ id: post!.id, accountId: null, snapshots }])
})
