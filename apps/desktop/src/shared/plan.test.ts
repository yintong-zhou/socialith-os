import { expect, it } from 'vitest'
import type { EditorialEntry, EditorialStatus } from './editorial'
import { openSlots, planSlotInput, type PlanSlot } from './plan'

const slot = (id: string, draftId: string | null): PlanSlot => ({
  id, planned: { at: 0, timeZone: 'UTC' }, pillar: 'Light', recurringFormat: 'Quick lesson', postType: 'reel', angle: 'Angle', idea: null, draftId
})
const entry = (draftId: string, status: EditorialStatus): EditorialEntry =>
  ({ draftId, versionId: draftId, revision: 1, caption: '', status, review: null })

it('shows a slot until its draft goes to review, so each piece appears once', () => {
  const statuses: EditorialStatus[] = ['draft', 'inReview', 'approved', 'published']
  const slots = [slot('free', null), ...statuses.map((status) => slot(status, status)), slot('archived', 'no entry')]
  expect(openSlots(slots, statuses.map((status) => entry(status, status))).map(({ id }) => id)).toEqual(['free', 'draft'])
})

it('requires a date, a one-line angle and a known post type', () => {
  const input = {
    planned: { local: '2027-01-19T09:30', timeZone: 'Europe/Rome' }, pillar: 'Light', recurringFormat: 'Quick lesson', postType: 'reel', angle: ' Arrive early ', ideaId: null
  }
  expect(planSlotInput.parse(input).angle).toBe('Arrive early')
  for (const change of [{ planned: null }, { angle: ' ' }, { angle: 'Two\nlines' }, { angle: 'x'.repeat(201) }, { postType: 'story' }, { pillar: '' }, { approved: true }]) {
    expect(planSlotInput.safeParse({ ...input, ...change }).success).toBe(false)
  }
})
