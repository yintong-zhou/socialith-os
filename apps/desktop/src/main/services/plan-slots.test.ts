import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openSlots, type PlanSlotInput } from '../../shared/plan'
import { openStore, type Store } from '../storage/store'
import { archiveDraft, ensureWorkspace, restoreDraft, reviseDraft } from './drafts'
import { decideEditorialReview, listEditorialCalendar, readEditorialDetail, submitEditorialReview } from './editorial'
import { saveNicheBrief } from './niche-validation'
import { deletePlanSlot, listPlanSlots, savePlanSlot } from './plan-slots'
import { addResearchIdea } from './research'
import { createStudioDraft, readStudioLibrary } from './studio'
import { importStudioAsset } from './studio-media'

const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=', 'base64')
const planned = { local: '2027-01-19T09:30', timeZone: 'Europe/Rome' }
const plannedAt = { at: Date.parse('2027-01-19T08:30:00Z'), timeZone: 'Europe/Rome' }
const input: PlanSlotInput = { planned, pillar: 'Light', recurringFormat: 'Quick lesson', postType: 'image', angle: 'Arrive before dawn', ideaId: null }
const fields = { platform: 'instagram', format: 'image', caption: 'Synthetic caption', script: '', assetIds: [] as string[] } as const
const code = (value: string) => expect.objectContaining({ code: value })
const agree = async () => true
let directory: string
let store: Store
let workspaceId: string
let other: string

function saveBrief(workspace: string, pillars = ['Light', 'Gear', 'Places'], names = ['Quick lesson', 'Field notes', 'Before and after']) {
  saveNicheBrief(store, workspace, {
    niche: 'Harbours', audience: 'Hobbyists', positioning: 'Practical', voice: 'Calm', pillars,
    formats: names.map((name) => ({ name, description: 'Synthetic', cadence: 'weekly' }))
  })
}
function saveIdea(workspace: string): string {
  const saved = addResearchIdea(store, workspace, { title: 'Dawn', sourceUrl: 'https://example.test/dawn', niche: 'Photo', evidence: 'Synthetic', status: 'saved' })
  if (saved.kind !== 'created') throw new Error('Expected a new idea')
  return saved.idea.id
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'socialith-plan-'))
  store = openStore(join(directory, 'store'), join(import.meta.dirname, '../../../drizzle'))
  workspaceId = ensureWorkspace(store, 'Plan workspace').id
  other = ensureWorkspace(store, 'Other workspace').id
  saveBrief(workspaceId)
})
afterEach(() => { store.close(); rmSync(directory, { recursive: true, force: true }) })

it('adds, moves and deletes a slot', async () => {
  const ideaId = saveIdea(workspaceId)
  const slot = savePlanSlot(store, workspaceId, null, { ...input, ideaId })
  expect(slot).toMatchObject({ planned: plannedAt, pillar: 'Light', recurringFormat: 'Quick lesson', postType: 'image', idea: { id: ideaId, title: 'Dawn' }, draftId: null })
  const earlier = savePlanSlot(store, workspaceId, null, { ...input, planned: { ...planned, local: '2027-01-18T09:30' } })
  expect(listPlanSlots(store, workspaceId).map(({ id }) => id)).toEqual([earlier.id, slot.id])

  const moved = savePlanSlot(store, workspaceId, slot.id, { ...input, planned: { local: '2027-01-17T10:00', timeZone: 'UTC' }, pillar: 'Gear' })
  expect(moved).toMatchObject({ id: slot.id, planned: { at: Date.parse('2027-01-17T10:00:00Z'), timeZone: 'UTC' }, pillar: 'Gear', idea: null })
  const confirm = vi.fn(async () => false)
  expect(await deletePlanSlot(store, workspaceId, slot.id, confirm)).toBe(false)
  expect(confirm).toHaveBeenCalledWith({ planned: moved.planned, angle: input.angle })
  expect(listPlanSlots(store, workspaceId)).toEqual([moved, earlier])
  expect(await deletePlanSlot(store, workspaceId, slot.id, agree)).toBe(true)
  expect(listPlanSlots(store, workspaceId)).toEqual([earlier])
  expect(() => savePlanSlot(store, workspaceId, slot.id, input)).toThrow(code('slotMissing'))
  // Rome skips 02:30 that night.
  expect(() => savePlanSlot(store, workspaceId, null, { ...input, planned: { ...planned, local: '2027-03-28T02:30' } })).toThrow(code('invalidPlannedTime'))
})

it('takes the pillar and the recurring format from the brief and keeps them when the brief changes', () => {
  expect(() => savePlanSlot(store, workspaceId, null, { ...input, pillar: 'Invented' })).toThrow(code('slotOutsideBrief'))
  expect(() => savePlanSlot(store, workspaceId, null, { ...input, recurringFormat: 'Invented' })).toThrow(code('slotOutsideBrief'))
  expect(() => savePlanSlot(store, other, null, input)).toThrow(code('slotOutsideBrief'))
  const slot = savePlanSlot(store, workspaceId, null, input)
  saveBrief(workspaceId, ['New A', 'New B', 'New C'], ['New 1', 'New 2', 'New 3'])
  expect(listPlanSlots(store, workspaceId)).toEqual([slot])
  // The stored values stay valid for this slot only.
  expect(savePlanSlot(store, workspaceId, slot.id, { ...input, angle: 'Another angle' })).toMatchObject({ pillar: 'Light', angle: 'Another angle' })
  expect(savePlanSlot(store, workspaceId, slot.id, { ...input, pillar: 'New A' })).toMatchObject({ pillar: 'New A', recurringFormat: 'Quick lesson' })
  expect(() => savePlanSlot(store, workspaceId, slot.id, input)).toThrow(code('slotOutsideBrief'))
})

it('plans a post without a brief, and takes a pillar once there is one', () => {
  const blank = { ...input, pillar: '', recurringFormat: '' }
  const slot = savePlanSlot(store, other, null, blank)
  expect(listPlanSlots(store, other)).toEqual([slot])
  expect(slot).toMatchObject({ pillar: '', recurringFormat: '', angle: input.angle })
  expect(() => savePlanSlot(store, other, slot.id, input)).toThrow(code('slotOutsideBrief'))
  saveBrief(other)
  expect(savePlanSlot(store, other, slot.id, input)).toMatchObject({ pillar: 'Light', recurringFormat: 'Quick lesson' })
  expect(savePlanSlot(store, other, slot.id, blank)).toMatchObject({ pillar: '', recurringFormat: '' })
})

it('gives a slot one draft, keeps it from deletion and stores no draft when the slot is taken', async () => {
  const ideaId = saveIdea(workspaceId)
  const slot = savePlanSlot(store, workspaceId, null, input)
  const draft = createStudioDraft(store, workspaceId, fields, undefined, slot.id)
  expect(readStudioLibrary(store, workspaceId).draftSlots).toEqual({ [draft.id]: { ...slot, draftId: draft.id } })

  expect(() => createStudioDraft(store, workspaceId, fields, ideaId, slot.id)).toThrow(code('slotUnavailable'))
  expect(() => createStudioDraft(store, workspaceId, fields, undefined, crypto.randomUUID())).toThrow(code('slotUnavailable'))
  expect(readStudioLibrary(store, workspaceId)).toMatchObject({ drafts: [{ id: draft.id }], draftIdeas: {} })

  const ask = vi.fn(agree)
  await expect(deletePlanSlot(store, workspaceId, slot.id, ask)).rejects.toThrow(code('slotHasDraft'))
  expect(ask).not.toHaveBeenCalled()
  expect(() => savePlanSlot(store, workspaceId, slot.id, { ...input, postType: 'reel' })).toThrow(code('slotHasDraft'))
  expect(() => savePlanSlot(store, workspaceId, slot.id, { ...input, ideaId })).toThrow(code('slotHasDraft'))
  expect(savePlanSlot(store, workspaceId, slot.id, { ...input, pillar: 'Gear' })).toMatchObject({ pillar: 'Gear', draftId: draft.id })
  archiveDraft(store, workspaceId, draft.id)
  await expect(deletePlanSlot(store, workspaceId, slot.id, agree)).rejects.toThrow(code('slotHasDraft'))

  const second = savePlanSlot(store, workspaceId, null, input)
  // A draft that takes the slot while the confirmation is open keeps it.
  const raced = savePlanSlot(store, workspaceId, null, input)
  await expect(deletePlanSlot(store, workspaceId, raced.id, async () => {
    createStudioDraft(store, workspaceId, fields, undefined, raced.id)
    return true
  })).rejects.toThrow(code('slotHasDraft'))
  expect(() => store.client.prepare('UPDATE plan_slots SET draft_id = ? WHERE id = ?').run(draft.id, second.id)).toThrow(/UNIQUE/)
})

it('hides the slot of an archived draft and shows it again after a restore', () => {
  const slot = savePlanSlot(store, workspaceId, null, input)
  const { id } = createStudioDraft(store, workspaceId, fields, undefined, slot.id)
  const open = () => openSlots(listPlanSlots(store, workspaceId), listEditorialCalendar(store, workspaceId))
  const before = open()
  expect(before).toEqual([{ ...slot, draftId: id }])
  archiveDraft(store, workspaceId, id)
  expect(open()).toEqual([])
  restoreDraft(store, workspaceId, id)
  expect(open()).toEqual(before)
  expect(readEditorialDetail(store, workspaceId, id)).toMatchObject({ entry: { status: 'draft', review: null }, slotTime: plannedAt })
})

it('keeps slots, ideas and drafts inside their workspace', async () => {
  saveBrief(other)
  const slot = savePlanSlot(store, workspaceId, null, input)
  const foreignIdea = saveIdea(other)
  const foreignDraft = createStudioDraft(store, other, fields)
  expect(listPlanSlots(store, other)).toEqual([])
  expect(() => savePlanSlot(store, other, slot.id, input)).toThrow(code('slotMissing'))
  await expect(deletePlanSlot(store, other, slot.id, agree)).rejects.toThrow(code('slotMissing'))
  expect(() => createStudioDraft(store, other, fields, undefined, slot.id)).toThrow(code('slotUnavailable'))
  expect(() => savePlanSlot(store, workspaceId, null, { ...input, ideaId: foreignIdea })).toThrow(code('ideaMissing'))
  expect(() => listPlanSlots(store, crypto.randomUUID())).toThrow(code('NOT_FOUND'))
  // The database refuses it too.
  for (const [column, id] of [['idea_id', foreignIdea], ['draft_id', foreignDraft.id]]) {
    expect(() => store.client.prepare(`UPDATE plan_slots SET ${column} = ? WHERE id = ?`).run(id!, slot.id)).toThrow(/FOREIGN KEY/)
  }
  expect(listPlanSlots(store, workspaceId)).toEqual([slot])
})

it('suggests the slot time for the review, follows the time sent, and never touches an approval', async () => {
  const file = join(directory, 'fixture.png')
  writeFileSync(file, pixel)
  const asset = await importStudioAsset(store, workspaceId, file)
  const slot = savePlanSlot(store, workspaceId, null, input)
  const draft = createStudioDraft(store, workspaceId, { ...fields, assetIds: [asset.id] }, undefined, slot.id)
  const ref = { draftId: draft.id, versionId: draft.version.id }
  expect(readEditorialDetail(store, workspaceId, draft.id)).toMatchObject({ slotTime: plannedAt, entry: { status: 'draft' }, history: [] })

  const friday = { local: '2027-01-22T18:00', timeZone: 'Europe/Rome' }
  const sent = await submitEditorialReview(store, workspaceId, ref, friday)
  expect(sent.slotTime).toEqual(sent.entry.review!.planned)
  await decideEditorialReview(store, workspaceId, { ...ref, reviewId: sent.entry.review!.id }, 'approved', async () => true)
  savePlanSlot(store, workspaceId, slot.id, { ...input, pillar: 'Gear' })
  expect(readEditorialDetail(store, workspaceId, draft.id)).toMatchObject({ slotTime: plannedAt, entry: { status: 'approved', review: { planned: sent.slotTime } } })

  // Without a time, the slot keeps its own.
  const revised = reviseDraft(store, workspaceId, { draftId: draft.id, caption: 'Edited' })
  const unplanned = await submitEditorialReview(store, workspaceId, { draftId: draft.id, versionId: revised.version.id }, null)
  expect(unplanned).toMatchObject({ slotTime: plannedAt, entry: { review: { planned: null } } })
  expect(readEditorialDetail(store, workspaceId, createStudioDraft(store, workspaceId, fields).id).slotTime).toBeNull()
})
