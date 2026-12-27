import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { postState } from '../../shared/editorial'
import { editorialReviews } from '../storage/schema'
import { openStore, type Store } from '../storage/store'
import { archiveDraft, createDraft, ensureWorkspace, listArchivedDrafts, restoreDraft, reviseDraft } from './drafts'
import { approvedCaption, decideEditorialReview, exportApprovedPackage, listEditorialCalendar, readEditorialDetail, submitEditorialReview } from './editorial'
import { resolvePlannedTime } from './editorial-time'
import { importStudioAsset } from './studio-media'
import { listWorkspaces, removeAccount, saveAccount } from './workspaces'

const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=', 'base64')
const plan = { local: '2027-01-19T09:30', timeZone: 'Europe/Rome' }
const confirm = async () => true
let directory: string
let store: Store

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'socialith-editorial-'))
  store = openStore(join(directory, 'store'), join(import.meta.dirname, '../../../drizzle'))
})

afterEach(() => {
  if (store.client.isOpen) store.close()
  rmSync(directory, { recursive: true, force: true })
})

async function setup() {
  const { id: workspaceId } = ensureWorkspace(store, 'Editorial test workspace')
  const path = join(directory, 'fixture.png')
  writeFileSync(path, pixel)
  const asset = await importStudioAsset(store, workspaceId, path)
  const draft = createDraft(store, workspaceId, { format: 'image', assetIds: [asset.id], caption: 'Original caption' })
  return { workspaceId, asset, ref: { draftId: draft.id, versionId: draft.version.id } }
}

function addAccount(workspaceId: string, handle: string): string {
  saveAccount(store, workspaceId, null, { platform: 'instagram', handle, focus: '' })
  return listWorkspaces(store).find(({ id }) => id === workspaceId)!.accounts.find((account) => account.handle === handle)!.id
}

it('resolves wall time across offsets and rejects gaps, overlaps and invalid dates', () => {
  expect(resolvePlannedTime(plan)?.at).toBe(Date.parse('2027-01-19T08:30:00Z'))
  expect(resolvePlannedTime({ local: '2027-06-05T00:10', timeZone: 'Asia/Kathmandu' })?.at)
    .toBe(Date.parse('2027-06-04T18:25:00Z'))
  expect(resolvePlannedTime({ local: '2027-07-06T09:30', timeZone: 'Europe/Rome' })?.at)
    .toBe(Date.parse('2027-07-06T07:30:00Z'))
  for (const local of ['2027-03-28T02:30', '2027-10-31T02:30', '2027-02-29T02:30', '2027-10-31T24:00']) {
    expect(() => resolvePlannedTime({ local, timeZone: 'Europe/Rome' })).toThrow(expect.objectContaining({ code: 'invalidPlannedTime' }))
  }
  expect(() => resolvePlannedTime({ ...plan, timeZone: 'Mars/Base' })).toThrow(expect.objectContaining({ code: 'invalidPlannedTime' }))
  expect(resolvePlannedTime(null)).toBeNull()
})

it('requires a current human approval before preparing a manual publication package', async () => {
  const { workspaceId, ref } = await setup()
  const folder = join(directory, 'exports')
  mkdirSync(folder)
  const choose = vi.fn(async () => folder)
  const first = await submitEditorialReview(store, workspaceId, ref, plan)
  const review = { ...ref, reviewId: first.entry.review!.id }
  expect(first.entry.status).toBe('inReview')
  await expect(exportApprovedPackage(store, workspaceId, review, choose)).rejects.toMatchObject({ code: 'approvalRequired' })
  expect(choose).not.toHaveBeenCalled()
  expect(await decideEditorialReview(store, workspaceId, review, 'approved', async () => false)).toBeNull()
  expect(readEditorialDetail(store, workspaceId, ref.draftId).entry.status).toBe('inReview')

  const accepted = await decideEditorialReview(store, workspaceId, review, 'approved', confirm)
  expect(accepted?.entry.status).toBe('approved')
  const publishedPackage = await exportApprovedPackage(store, workspaceId, review, choose)
  expect(choose).toHaveBeenCalledOnce()
  expect(publishedPackage!.folder).toMatch(/^socialith-v1-/)
  expect(JSON.parse(readFileSync(join(folder, publishedPackage!.folder, 'manifest.json'), 'utf8'))).toMatchObject({
    editorialApproval: { reviewId: review.reviewId, plannedAt: Date.parse('2027-01-19T08:30:00Z'), timeZone: 'Europe/Rome' }
  })
  expect(readFileSync(join(folder, publishedPackage!.folder, 'caption.txt'), 'utf8')).toBe('Original caption')
  const other = ensureWorkspace(store, 'Other workspace').id
  expect(listEditorialCalendar(store, other)).toEqual([])
  await expect(exportApprovedPackage(store, other, review, async () => folder)).rejects.toMatchObject({ code: 'NOT_FOUND' })
})

it('keeps decisions in history and invalidates approval when the date or draft version changes', async () => {
  const { workspaceId, ref } = await setup()
  const first = await submitEditorialReview(store, workspaceId, ref, plan)
  const firstRef = { ...ref, reviewId: first.entry.review!.id }
  const rejected = await decideEditorialReview(store, workspaceId, firstRef, 'changesRequested', confirm)
  expect(rejected?.entry.status).toBe('draft')
  expect(rejected?.history[0]?.decision).toBe('changesRequested')
  await expect(exportApprovedPackage(store, workspaceId, firstRef, async () => directory))
    .rejects.toMatchObject({ code: 'approvalRequired' })

  const second = await submitEditorialReview(store, workspaceId, ref, plan)
  expect((await submitEditorialReview(store, workspaceId, ref, plan)).history).toHaveLength(2)
  const secondRef = { ...ref, reviewId: second.entry.review!.id }
  await decideEditorialReview(store, workspaceId, secondRef, 'approved', confirm)
  const changedTime = await submitEditorialReview(store, workspaceId, ref, { ...plan, local: '2027-01-19T10:30' })
  expect(changedTime.entry.status).toBe('inReview')
  await expect(exportApprovedPackage(store, workspaceId, secondRef, async () => directory))
    .rejects.toMatchObject({ code: 'reviewChanged' })
  const thirdRef = { ...ref, reviewId: changedTime.entry.review!.id }
  await decideEditorialReview(store, workspaceId, thirdRef, 'approved', confirm)
  reviseDraft(store, workspaceId, { draftId: ref.draftId, caption: 'MCP revision' })
  expect(listEditorialCalendar(store, workspaceId)[0]).toMatchObject({ revision: 2, status: 'draft', review: null })
  expect(readEditorialDetail(store, workspaceId, ref.draftId).history.map(({ decision }) => decision))
    .toEqual(['approved', 'approved', 'changesRequested'])
  await expect(exportApprovedPackage(store, workspaceId, thirdRef, async () => directory))
    .rejects.toMatchObject({ code: 'reviewChanged' })
})

it('keeps the planned day of a reviewed post through requested changes and new versions, never its approval', async () => {
  const { workspaceId, ref } = await setup()
  const time = { at: Date.parse('2027-01-19T08:30:00Z'), timeZone: 'Europe/Rome' }
  const current = () => listEditorialCalendar(store, workspaceId)[0]!
  expect(current().time).toBeNull()
  const first = await submitEditorialReview(store, workspaceId, ref, plan)
  await decideEditorialReview(store, workspaceId, { ...ref, reviewId: first.entry.review!.id }, 'changesRequested', confirm)
  expect(postState(current())).toBe('changesRequested')
  expect(current().time).toEqual(time)

  const { version: { id: versionId } } = reviseDraft(store, workspaceId, { draftId: ref.draftId, caption: 'Second version' })
  expect(postState(current())).toBe('draft')
  expect(current()).toMatchObject({ review: null, time })
  const second = await submitEditorialReview(store, workspaceId, { ...ref, versionId }, plan)
  await decideEditorialReview(store, workspaceId, { ...ref, versionId, reviewId: second.entry.review!.id }, 'approved', confirm)
  reviseDraft(store, workspaceId, { draftId: ref.draftId, caption: 'Third version' })
  expect(current()).toMatchObject({ status: 'draft', review: null, time })
  // The last time sent counts, also when it is none.
  await submitEditorialReview(store, workspaceId, { ...ref, versionId: current().versionId }, null)
  expect(current().time).toBeNull()
})

it('gives the caption to copy only for a current approval', async () => {
  const { workspaceId, ref } = await setup()
  const sent = await submitEditorialReview(store, workspaceId, ref, null)
  const review = { ...ref, reviewId: sent.entry.review!.id }
  expect(() => approvedCaption(store, workspaceId, review)).toThrow(expect.objectContaining({ code: 'approvalRequired' }))
  await decideEditorialReview(store, workspaceId, review, 'approved', confirm)
  expect(approvedCaption(store, workspaceId, review)).toBe('Original caption')
  expect(() => approvedCaption(store, ensureWorkspace(store, 'Other workspace').id, review)).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }))
  reviseDraft(store, workspaceId, { draftId: ref.draftId, caption: 'Edited' })
  expect(() => approvedCaption(store, workspaceId, review)).toThrow(expect.objectContaining({ code: 'reviewChanged' }))
})

it('names the target account in the approval, and asks again for another one', async () => {
  const { workspaceId, ref } = await setup()
  const other = ensureWorkspace(store, 'Other workspace').id
  const [first, second, foreign] = [addAccount(workspaceId, 'first'), addAccount(workspaceId, 'second'), addAccount(other, 'foreign')]
  const send = (accountId: string | null) => submitEditorialReview(store, workspaceId, ref, plan, accountId)
  await expect(send(null)).rejects.toMatchObject({ code: 'accountRequired' })
  await expect(send(foreign)).rejects.toMatchObject({ code: 'accountMissing' })
  expect(readEditorialDetail(store, workspaceId, ref.draftId).history).toEqual([])

  const sent = await send(first)
  expect(sent.entry).toMatchObject({ status: 'inReview', review: { account: { id: first, handle: 'first', current: true } } })
  const review = { ...ref, reviewId: sent.entry.review!.id }
  const asked = vi.fn(confirm)
  await decideEditorialReview(store, workspaceId, review, 'approved', asked)
  expect(asked).toHaveBeenCalledWith(expect.objectContaining({ account: 'first' }))
  const { folder } = (await exportApprovedPackage(store, workspaceId, review, async () => directory))!
  expect(JSON.parse(readFileSync(join(directory, folder, 'manifest.json'), 'utf8'))).toMatchObject({ editorialApproval: { account: 'first' } })

  expect((await send(first)).history).toHaveLength(1)
  const moved = await send(second)
  expect(moved).toMatchObject({ entry: { status: 'inReview' }, history: [{ account: { handle: 'second' } }, { decision: 'approved', account: { handle: 'first' } }] })
  await expect(exportApprovedPackage(store, workspaceId, review, async () => directory)).rejects.toMatchObject({ code: 'reviewChanged' })
})

it.each(['renamed', 'removed'])('takes the approval back when its account is %s, and keeps the planned day', async (change) => {
  const { workspaceId, ref } = await setup()
  const accountId = addAccount(workspaceId, 'first')
  const save = (handle: string, focus = '') => saveAccount(store, workspaceId, accountId, { platform: 'instagram', handle, focus })
  const drop = () => { if (change === 'renamed') save('second'); else removeAccount(store, workspaceId, accountId) }
  const current = () => listEditorialCalendar(store, workspaceId)[0]!
  const send = async () => ({ ...ref, reviewId: (await submitEditorialReview(store, workspaceId, ref, plan, accountId)).entry.review!.id })

  const review = await send()
  await decideEditorialReview(store, workspaceId, review, 'approved', confirm)
  save('first', 'Behind the scenes')
  expect(approvedCaption(store, workspaceId, review)).toBe('Original caption')
  const { time } = current()
  drop()
  expect(current()).toMatchObject({ status: 'draft', review: null, time })
  expect(readEditorialDetail(store, workspaceId, ref.draftId).history).toMatchObject([{ decision: 'approved', account: { handle: 'first', current: false } }])
  expect(() => approvedCaption(store, workspaceId, review)).toThrow(expect.objectContaining({ code: 'reviewChanged' }))
  await expect(exportApprovedPackage(store, workspaceId, review, async () => directory)).rejects.toMatchObject({ code: 'reviewChanged' })
})

it('refuses the approval when its account changes while the operator confirms', async () => {
  const { workspaceId, ref } = await setup()
  const accountId = addAccount(workspaceId, 'first')
  const review = { ...ref, reviewId: (await submitEditorialReview(store, workspaceId, ref, null, accountId)).entry.review!.id }
  await expect(decideEditorialReview(store, workspaceId, review, 'approved', async () => {
    saveAccount(store, workspaceId, accountId, { platform: 'instagram', handle: 'second', focus: '' })
    return true
  })).rejects.toMatchObject({ code: 'reviewChanged' })
})

it('keeps the approvals given before accounts were part of them', async () => {
  const { workspaceId, ref, asset } = await setup()
  const review = { ...ref, reviewId: (await submitEditorialReview(store, workspaceId, ref, null)).entry.review!.id }
  await decideEditorialReview(store, workspaceId, review, 'approved', confirm)
  // The shape written by earlier versions: a change here would take back every approval already given.
  const before = [1, 'instagram-manual', workspaceId, ref.draftId, ref.versionId, 'Original caption', '', 'image', [[asset.id, asset.sha256]], null, null]
  expect(store.db.select().from(editorialReviews).get()?.fingerprint).toBe(createHash('sha256').update(JSON.stringify(before)).digest('hex'))
  addAccount(workspaceId, 'first')
  expect(listEditorialCalendar(store, workspaceId)[0]).toMatchObject({ status: 'approved', review: { account: null } })
  expect(approvedCaption(store, workspaceId, review)).toBe('Original caption')
})

it('restores an archived post with the approval it had, still bound to its version', async () => {
  const { workspaceId, ref } = await setup()
  const folder = join(directory, 'exports')
  mkdirSync(folder)
  const sent = await submitEditorialReview(store, workspaceId, ref, plan)
  const review = { ...ref, reviewId: sent.entry.review!.id }
  await decideEditorialReview(store, workspaceId, review, 'approved', confirm)
  const approved = readEditorialDetail(store, workspaceId, ref.draftId)
  expect(approved.entry).toMatchObject({ status: 'approved', review: { id: review.reviewId, planned: { at: Date.parse('2027-01-19T08:30:00Z') } } })

  archiveDraft(store, workspaceId, ref.draftId)
  expect(listEditorialCalendar(store, workspaceId)).toEqual([])
  expect(listArchivedDrafts(store, workspaceId)).toMatchObject([{ id: ref.draftId, version: { id: ref.versionId } }])
  await expect(exportApprovedPackage(store, workspaceId, review, async () => folder)).rejects.toMatchObject({ code: 'ARCHIVED' })

  restoreDraft(store, workspaceId, ref.draftId)
  expect(readEditorialDetail(store, workspaceId, ref.draftId)).toEqual(approved)
  expect(listEditorialCalendar(store, workspaceId)).toEqual([approved.entry])
  expect(await exportApprovedPackage(store, workspaceId, review, async () => folder)).not.toBeNull()
  reviseDraft(store, workspaceId, { draftId: ref.draftId, caption: 'Edited after the restore' })
  await expect(exportApprovedPackage(store, workspaceId, review, async () => folder)).rejects.toMatchObject({ code: 'reviewChanged' })
})

it('rechecks approval when the draft changes during confirmation or destination selection', async () => {
  const { workspaceId, ref } = await setup()
  const first = await submitEditorialReview(store, workspaceId, ref, null)
  const firstRef = { ...ref, reviewId: first.entry.review!.id }
  const edit = () => reviseDraft(store, workspaceId, { draftId: ref.draftId, caption: 'Another revision' })
  await expect(decideEditorialReview(store, workspaceId, firstRef, 'approved', async () => {
    edit()
    return true
  })).rejects.toMatchObject({ code: 'reviewChanged' })

  const current = { ...ref, versionId: readEditorialDetail(store, workspaceId, ref.draftId).version.id }
  const second = await submitEditorialReview(store, workspaceId, current, null)
  const secondRef = { ...current, reviewId: second.entry.review!.id }
  await decideEditorialReview(store, workspaceId, secondRef, 'approved', confirm)
  const folder = join(directory, 'exports')
  mkdirSync(folder)
  await expect(exportApprovedPackage(store, workspaceId, secondRef, async () => {
    archiveDraft(store, workspaceId, ref.draftId)
    return folder
  })).rejects.toMatchObject({ code: 'ARCHIVED' })
  expect(readdirSync(folder)).toEqual([])
  expect(listEditorialCalendar(store, workspaceId)).toEqual([])
})

it.each([false, true])('stages privately until the final approval check (revision changed: %s)', async (revisionChanged) => {
  const { workspaceId, ref } = await setup()
  const detail = await submitEditorialReview(store, workspaceId, ref, null)
  const review = { ...ref, reviewId: detail.entry.review!.id }
  await decideEditorialReview(store, workspaceId, review, 'approved', confirm)
  const destination = join(directory, 'exports')
  const stagingParent = join(store.dataDir, 'tmp')
  mkdirSync(destination)

  const transaction = store.db.transaction.bind(store.db)
  const finalCheck = vi.spyOn(store.db, 'transaction').mockImplementationOnce((check, config) => {
    expect(readdirSync(destination)).toEqual([])
    const staged = readdirSync(stagingParent)
    expect(staged).toHaveLength(1)
    const packagePath = join(stagingParent, staged[0]!)
    expect(readFileSync(join(packagePath, 'media', '01.png'))).toEqual(pixel)
    expect(JSON.parse(readFileSync(join(packagePath, 'manifest.json'), 'utf8'))).toMatchObject({
      editorialApproval: { reviewId: review.reviewId }
    })
    if (revisionChanged) reviseDraft(store, workspaceId, { draftId: ref.draftId, caption: 'New caption' })
    return transaction(check, config)
  })

  try {
    const exported = exportApprovedPackage(store, workspaceId, review, async () => destination)
    if (revisionChanged) {
      await expect(exported).rejects.toMatchObject({ code: 'reviewChanged' })
      expect(readdirSync(destination)).toEqual([])
    } else {
      const { folder } = (await exported)!
      expect(readdirSync(destination)).toEqual([folder])
      expect(readFileSync(join(destination, folder, 'media', '01.png'))).toEqual(pixel)
    }
    expect(readdirSync(stagingParent)).toEqual([])
    expect(finalCheck).toHaveBeenCalled()
  } finally {
    finalCheck.mockRestore()
  }
})
