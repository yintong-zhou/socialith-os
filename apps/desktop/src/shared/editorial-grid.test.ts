import { describe, expect, it } from 'vitest'
import type { EditorialDecision, EditorialEntry, EditorialStatus } from './editorial'
import { calendarItems, itemsByDay, monthGrid, unplannedEntries, unplannedInPlan } from './editorial-grid'
import { openSlots, type PlanSlot } from './plan'

const keys = (weeks: ReturnType<typeof monthGrid>): string[] => weeks.flat().map(({ key }) => key)
const inMonth = (weeks: ReturnType<typeof monthGrid>): string[] => weeks.flat().filter((day) => day.inMonth).map(({ key }) => key)

function entry(draftId: string, at: number | null, status: EditorialStatus = 'approved', decision: EditorialDecision | null = null): EditorialEntry {
  const time = at === null ? null : { at, timeZone: 'UTC' }
  return {
    draftId, versionId: `${draftId}-v`, revision: 1, caption: draftId, status, time, publishedBefore: null,
    review: { id: `${draftId}-r`, versionId: `${draftId}-v`, revision: 1, submittedAt: 0, decision, decidedAt: null, planned: time, account: null }
  }
}

describe('monthGrid', () => {
  it('fills whole weeks with flagged adjacent-month days', () => {
    // December 2026 starts on a Tuesday and ends on a Thursday.
    const weeks = monthGrid(2026, 11, 1)
    expect(weeks).toHaveLength(5)
    expect(weeks.every((week) => week.length === 7)).toBe(true)
    expect(weeks[0]!.slice(0, 2)).toMatchObject([{ key: '2026-11-30', inMonth: false }, { key: '2026-12-01', inMonth: true }])
    expect(weeks[4]!.slice(3)).toMatchObject([
      { key: '2026-12-31', inMonth: true }, { key: '2027-01-01', inMonth: false },
      { key: '2027-01-02', inMonth: false }, { key: '2027-01-03', inMonth: false }
    ])
    expect(weeks[0]![0]!.at).toBe(Date.UTC(2026, 10, 30))
  })

  it('starts weeks on Sunday or Monday', () => {
    // February 2026 starts on a Sunday and has exactly four weeks.
    const sunday = monthGrid(2026, 1, 0)
    expect(sunday).toHaveLength(4)
    expect(sunday[0]![0]).toMatchObject({ key: '2026-02-01', inMonth: true })
    const monday = monthGrid(2026, 1, 1)
    expect(monday).toHaveLength(5)
    expect(monday[0]!.filter((day) => !day.inMonth)).toHaveLength(6)
    expect(monday[0]![0]!.key).toBe('2026-01-26')
    expect(monday[0]![6]!.key).toBe('2026-02-01')
  })

  it('handles a leap-year February and the six-week case', () => {
    expect(inMonth(monthGrid(2024, 1, 1)).at(-1)).toBe('2024-02-29')
    expect(inMonth(monthGrid(2024, 1, 1))).toHaveLength(29)
    expect(inMonth(monthGrid(2026, 1, 1))).toHaveLength(28)
    // August 2026 starts on a Saturday: 5 leading days with Monday start, so 6 weeks.
    expect(monthGrid(2026, 7, 1)).toHaveLength(6)
  })

  it('keeps consecutive dates across a DST change', () => {
    const days = keys(monthGrid(2026, 2, 1))
    expect(new Set(days).size).toBe(days.length)
    for (let index = 1; index < days.length; index++) {
      expect(Date.parse(days[index]!) - Date.parse(days[index - 1]!)).toBe(86_400_000)
    }
    expect(inMonth(monthGrid(2026, 2, 1))).toHaveLength(31)
  })
})

const plannedByDay = (entries: EditorialEntry[], timeZone: string, slots: PlanSlot[] = []) => itemsByDay(calendarItems(entries, slots), timeZone)

describe('calendarItems and itemsByDay', () => {
  it('groups by the local date in the chosen time zone', () => {
    const entries = [entry('nye', Date.UTC(2026, 11, 31, 23, 30))]
    expect([...plannedByDay(entries, 'UTC').keys()]).toEqual(['2026-12-31'])
    expect([...plannedByDay(entries, 'America/Los_Angeles').keys()]).toEqual(['2026-12-31'])
    expect([...plannedByDay(entries, 'Europe/Rome').keys()]).toEqual(['2027-01-01'])
    expect([...plannedByDay(entries, 'Pacific/Kiritimati').keys()]).toEqual(['2027-01-01'])
  })

  it('keeps both sides of a DST shift on the same local day', () => {
    // Rome springs forward at 2026-03-29T01:00Z (02:00 local becomes 03:00).
    const grouped = plannedByDay([entry('after', Date.UTC(2026, 2, 29, 1, 30)), entry('before', Date.UTC(2026, 2, 29, 0, 30))], 'Europe/Rome')
    expect([...grouped.keys()]).toEqual(['2026-03-29'])
    expect(grouped.get('2026-03-29')!.map((item) => item.entry?.draftId)).toEqual(['before', 'after'])
  })

  it('keeps a draft with a time on its day and leaves out entries without one', () => {
    const entries = [
      entry('edited', Date.UTC(2026, 11, 1), 'draft'), entry('unplanned', null, 'inReview'),
      entry('review', Date.UTC(2026, 11, 1, 9), 'inReview')
    ]
    expect([...plannedByDay(entries, 'UTC').values()].flat().map((item) => item.entry?.draftId)).toEqual(['edited', 'review'])
    expect(unplannedEntries(entries, []).map(({ draftId }) => draftId)).toEqual(['unplanned'])
  })

  it('shows a slot with requested changes once, on its own day, and tells it from a plain draft', () => {
    const slot = (id: string, draftId: string | null): PlanSlot => ({
      id, planned: { at: Date.UTC(2026, 11, 5), timeZone: 'UTC' }, pillar: 'Light', recurringFormat: 'Quick lesson', postType: 'reel', angle: id, idea: null, draftId
    })
    const entries = [entry('changes', Date.UTC(2026, 11, 2), 'draft', 'changesRequested'), entry('draft', null, 'draft'), entry('live', Date.UTC(2026, 11, 6), 'published')]
    const open = openSlots([slot('one', 'changes'), slot('two', 'draft'), slot('three', null)], entries)
    expect(calendarItems(entries, open).map((item) => [item.slot?.id ?? item.entry?.draftId, item.at, item.state])).toEqual([
      ['one', Date.UTC(2026, 11, 5), 'changesRequested'], ['two', Date.UTC(2026, 11, 5), 'draft'], ['three', Date.UTC(2026, 11, 5), 'empty'],
      ['live', Date.UTC(2026, 11, 6), 'published']
    ])
    expect(unplannedEntries(entries, open)).toEqual([])
  })

  it('shows every entry once, also when a post leaves its slot for review without a time', () => {
    const slots = ['draft', 'review'].map((id): PlanSlot => ({
      id, planned: { at: Date.UTC(2026, 11, 1), timeZone: 'UTC' }, pillar: 'Light', recurringFormat: 'Quick lesson', postType: 'reel', angle: id, idea: null, draftId: id
    }))
    const entries = [entry('draft', null, 'draft'), entry('review', null, 'inReview'), entry('loose', null, 'draft'), entry('timed', Date.UTC(2026, 11, 2))]
    const open = openSlots(slots, entries)
    expect(calendarItems(entries, open).map((item) => item.slot?.id ?? item.entry?.draftId)).toEqual(['draft', 'timed'])
    expect(unplannedEntries(entries, open).map(({ draftId }) => draftId)).toEqual(['review', 'loose'])
  })

  it('shows an edited published post once in the plan: on the day of its slot, or without a time', () => {
    const publishedBefore = { at: Date.UTC(2026, 10, 20), timeZone: 'UTC', revision: 1 }
    const edited = (id: string): EditorialEntry => ({ ...entry(id, null, 'draft'), publishedBefore })
    const entries = [edited('this month'), edited('other month'), edited('no slot'), entry('loose', null, 'draft'), entry('review', null, 'inReview')]
    const slots = ([['this month', 11], ['other month', 5]] as const).map(([id, month]): PlanSlot => ({
      id, planned: { at: Date.UTC(2026, month, 1), timeZone: 'UTC' }, pillar: 'Light', recurringFormat: 'Quick lesson', postType: 'reel', angle: id, idea: null, draftId: id
    }))
    const open = openSlots(slots, entries)
    expect(calendarItems(entries, open).map((item) => [item.slot?.id, item.publishedBefore]))
      .toEqual([['other month', publishedBefore], ['this month', publishedBefore]])
    expect(unplannedInPlan(entries, open).map(({ draftId }) => draftId)).toEqual(['no slot', 'review'])
    // Publishing lists the loose drafts too.
    expect(unplannedEntries(entries, open).map(({ draftId }) => draftId)).toEqual(['no slot', 'loose', 'review'])
  })

  it('puts slots between the posts of the same day', () => {
    const slot = (id: string, at: number): PlanSlot => ({
      id, planned: { at, timeZone: 'UTC' }, pillar: 'Light', recurringFormat: 'Quick lesson', postType: 'reel', angle: id, idea: null, draftId: null
    })
    const grouped = plannedByDay([entry('late', Date.UTC(2026, 11, 1, 18)), entry('early', Date.UTC(2026, 11, 1, 8))], 'UTC',
      [slot('other day', Date.UTC(2026, 11, 2, 9)), slot('noon', Date.UTC(2026, 11, 1, 12))])
    expect([...grouped].map(([day, items]) => [day, items.map((item) => item.slot?.id ?? item.entry?.draftId)]))
      .toEqual([['2026-12-01', ['early', 'noon', 'late']], ['2026-12-02', ['other day']]])
  })
})
