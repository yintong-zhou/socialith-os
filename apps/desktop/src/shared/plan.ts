import { z } from 'zod'
import type { ProviderRunStatus, RunCost } from './ai-provider'
import { editorialPlan, wallTime, wallTimeFormatter, type EditorialEntry, type PlannedTime } from './editorial'
import { line, NICHE_LIMITS, providerChoice } from './niche'
import type { ResearchIdea, ResearchReference } from './research'
import { CONTENT_FORMATS, studioId, type ContentFormat } from './studio'

export const MAX_ANGLE_LENGTH = 200

/**
 * One place in the weekly plan (YIN-72): a time to fill with a post, before any draft exists. It approves and publishes nothing.
 * `recurringFormat` is a format of the niche brief, such as "Quick lesson"; `postType` is image, carousel or reel.
 * Pillar and recurring format are optional, so a plan can start without a brief: '' where there is none.
 */
export const planSlotInput = z.strictObject({
  planned: editorialPlan.unwrap(),
  pillar: line(NICHE_LIMITS.pillar).or(z.literal('')),
  recurringFormat: line(NICHE_LIMITS.formatName).or(z.literal('')),
  postType: z.enum(CONTENT_FORMATS),
  angle: line(MAX_ANGLE_LENGTH),
  ideaId: studioId.nullable()
})
export type PlanSlotInput = z.infer<typeof planSlotInput>

export type PlanSlot = {
  id: string
  planned: PlannedTime
  /** Text copied from the brief, or '': a later change of the brief does not reach it. */
  pillar: string
  recurringFormat: string
  postType: ContentFormat
  angle: string
  idea: ResearchReference | null
  draftId: string | null
}

/**
 * The slots the calendar still shows, so each piece appears once. A slot gives way to its post when the linked draft goes
 * to review, and comes back if the draft is edited again. The slot of an archived draft has no entry and stays hidden.
 */
export function openSlots(slots: PlanSlot[], entries: EditorialEntry[]): PlanSlot[] {
  const status = new Map(entries.map((entry) => [entry.draftId, entry.status]))
  return slots.filter(({ draftId }) => draftId === null || status.get(draftId) === 'draft')
}

const DAY = 86_400_000
const dateKey = (at: number) => new Date(at).toISOString().slice(0, 10)

/** What one proposal covers: a week from any day, or a calendar month from its first day. */
export const PLAN_PERIODS = ['week', 'month'] as const
export type PlanPeriod = typeof PLAN_PERIODS[number]

/** The calendar dates (YYYY-MM-DD) of the period that starts on `start`. */
export function periodDays(start: string, period: PlanPeriod): string[] {
  const days = Array.from({ length: period === 'week' ? 7 : 31 }, (_, index) => dateKey(Date.parse(start) + index * DAY))
  return period === 'week' ? days : days.filter((day) => day.startsWith(start.slice(0, 7)))
}

/** First days of the week that contains `today` and of the next ones. `weekStart` is 0 for Sunday, 1 for Monday. */
export function upcomingWeeks(today: string, weekStart: 0 | 1, count: number): string[] {
  const at = Date.parse(today)
  const first = at - (new Date(at).getUTCDay() - weekStart + 7) % 7 * DAY
  return Array.from({ length: count }, (_, index) => dateKey(first + index * 7 * DAY))
}

/** First days of the month that contains `today` and of the next ones. */
export function upcomingMonths(today: string, count: number): string[] {
  const at = new Date(today)
  return Array.from({ length: count }, (_, index) => dateKey(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + index, 1)))
}

/** An AI proposal for one week or one month. Main reads the brief, the ideas and the slots itself. Proposing saves nothing. */
export const proposeWeekRequest = z.strictObject({
  start: z.iso.date(),
  period: z.enum(PLAN_PERIODS),
  timeZone: editorialPlan.unwrap().shape.timeZone,
  choice: providerChoice
}).refine(({ start, period }) => period === 'week' || start.endsWith('-01'), { path: ['start'], message: 'A month starts on its first day' })
export type ProposeWeekRequest = z.infer<typeof proposeWeekRequest>
export type ProposeWeekResult =
  /** `skipped` counts the proposed slots that failed a check and were left out. */
  | { status: 'completed'; slots: PlanSlotInput[]; skipped: number } & RunCost
  | { status: Exclude<ProviderRunStatus, 'completed'> | 'invalid_result' | 'no_brief' | 'no_go' | 'too_long' } & RunCost

/** What a proposal sends, for main and for the panel that lists it: the ideas that nothing uses yet, shortlisted ones first. */
export const weekIdeas = (ideas: ResearchIdea[]): ResearchIdea[] =>
  (['shortlisted', 'saved'] as const).flatMap((status) => ideas.filter((idea) => idea.status === status && !idea.used))

/** And the slots of the period, also those whose post is in review or live. The slot of an archived draft no longer counts. */
export function periodSlots(slots: PlanSlot[], entries: EditorialEntry[], days: string[], timeZone: string): PlanSlot[] {
  const formatter = wallTimeFormatter(timeZone)
  const inPeriod = new Set(days)
  const drafts = new Set(entries.map(({ draftId }) => draftId))
  return slots.filter(({ draftId, planned }) =>
    (draftId === null || drafts.has(draftId)) && inPeriod.has(wallTime(formatter, planned.at).slice(0, 10)))
}
