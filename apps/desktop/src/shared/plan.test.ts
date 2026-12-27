import { expect, it } from 'vitest'
import type { EditorialEntry, EditorialStatus } from './editorial'
import { openSlots, periodDays, periodSlots, planSlotInput, proposeWeekRequest, upcomingMonths, upcomingWeeks, type PlanSlot } from './plan'

const slot = (id: string, draftId: string | null): PlanSlot => ({
  id, planned: { at: 0, timeZone: 'UTC' }, pillar: 'Light', recurringFormat: 'Quick lesson', postType: 'reel', angle: 'Angle', idea: null, draftId
})
const entry = (draftId: string, status: EditorialStatus): EditorialEntry =>
  ({ draftId, versionId: draftId, revision: 1, caption: '', status, review: null, time: null, publishedBefore: null })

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
  for (const change of [{ planned: null }, { angle: ' ' }, { angle: 'Two\nlines' }, { angle: 'x'.repeat(201) }, { postType: 'story' }, { pillar: 'Two\nlines' }, { approved: true }]) {
    expect(planSlotInput.safeParse({ ...input, ...change }).success).toBe(false)
  }
  // Without a brief there is no pillar and no recurring format.
  expect(planSlotInput.parse({ ...input, pillar: '', recurringFormat: '' })).toMatchObject({ pillar: '', recurringFormat: '' })
})

it('counts weeks in calendar dates, across years and clock changes', () => {
  expect(periodDays('2026-12-28', 'week')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
  expect(periodDays('2027-03-22', 'week').at(-1)).toBe('2027-03-28')
  // 27 December 2026 is a Sunday.
  expect(upcomingWeeks('2026-12-27', 1, 2)).toEqual(['2026-12-21', '2026-12-28'])
  expect(upcomingWeeks('2026-12-27', 0, 2)).toEqual(['2026-12-27', '2027-01-03'])
})

it('counts months in calendar dates, whatever their length', () => {
  expect(upcomingMonths('2026-12-31', 3)).toEqual(['2026-12-01', '2027-01-01', '2027-02-01'])
  expect(['2027-02-01', '2028-02-01', '2027-04-01', '2027-01-01'].map((start) => periodDays(start, 'month').length)).toEqual([28, 29, 30, 31])
  expect(periodDays('2027-02-01', 'month').at(-1)).toBe('2027-02-28')
})

it('accepts a month only from its first day', () => {
  const request = { start: '2027-01-18', period: 'week', timeZone: 'UTC', choice: { provider: 'codex', model: 'gpt-synthetic' } }
  expect(proposeWeekRequest.safeParse(request).success).toBe(true)
  expect(proposeWeekRequest.safeParse({ ...request, period: 'month' }).success).toBe(false)
  expect(proposeWeekRequest.safeParse({ ...request, period: 'month', start: '2027-01-01' }).success).toBe(true)
  expect(proposeWeekRequest.safeParse({ ...request, period: 'year' }).success).toBe(false)
})

it('counts the slots of a week in its time zone, also once their post is in review', () => {
  const at = (id: string, time: string, draftId: string | null = null) => ({ ...slot(id, draftId), planned: { at: Date.parse(time), timeZone: 'UTC' } })
  const slots = [
    at('first', '2027-01-17T23:30:00Z'), at('before', '2027-01-17T22:30:00Z'), at('after', '2027-01-24T23:30:00Z'),
    at('review', '2027-01-20T09:00:00Z', 'review'), at('archived', '2027-01-20T09:00:00Z', 'no entry')
  ]
  expect(periodSlots(slots, [entry('review', 'inReview')], periodDays('2027-01-18', 'week'), 'Europe/Rome').map(({ id }) => id)).toEqual(['first', 'review'])
})
