import { z } from 'zod'
import type { AgentTurnStatus } from './agent'
import { CLI_PROVIDERS } from './ai-provider'
import { codexEffort, codexModelId } from './content-fields'
import { editorialPlan, wallTime, wallTimeFormatter, type EditorialEntry, type PlannedTime } from './editorial'
import { line, NICHE_LIMITS } from './niche'
import type { ResearchIdea, ResearchReference } from './research'
import { CONTENT_FORMATS, studioId, type ContentFormat } from './studio'

export const MAX_ANGLE_LENGTH = 200

/**
 * One place in the weekly plan (YIN-72): a time to fill with a post, before any draft exists. It approves and publishes nothing.
 * `recurringFormat` is a format of the niche brief, such as "Quick lesson"; `postType` is image, carousel or reel.
 */
export const planSlotInput = z.strictObject({
  planned: editorialPlan.unwrap(),
  pillar: line(NICHE_LIMITS.pillar),
  recurringFormat: line(NICHE_LIMITS.formatName),
  postType: z.enum(CONTENT_FORMATS),
  angle: line(MAX_ANGLE_LENGTH),
  ideaId: studioId.nullable()
})
export type PlanSlotInput = z.infer<typeof planSlotInput>

export type PlanSlot = {
  id: string
  planned: PlannedTime
  /** Text copied from the brief: a later change of the brief does not reach it. */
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

/** The seven calendar dates (YYYY-MM-DD) of the week that starts on `start`. */
export const weekDays = (start: string): string[] =>
  Array.from({ length: 7 }, (_, index) => dateKey(Date.parse(start) + index * DAY))

/** First days of the week that contains `today` and of the next ones. `weekStart` is 0 for Sunday, 1 for Monday. */
export function upcomingWeeks(today: string, weekStart: 0 | 1, count: number): string[] {
  const at = Date.parse(today)
  const first = at - (new Date(at).getUTCDay() - weekStart + 7) % 7 * DAY
  return Array.from({ length: count }, (_, index) => dateKey(first + index * 7 * DAY))
}

/** An AI proposal for one week. Main reads the brief, the ideas and the slots itself. Proposing saves nothing. */
export const proposeWeekRequest = z.strictObject({
  start: z.iso.date(),
  timeZone: editorialPlan.unwrap().shape.timeZone,
  provider: z.enum(CLI_PROVIDERS), model: codexModelId, effort: codexEffort.nullable()
})
export type ProposeWeekRequest = z.infer<typeof proposeWeekRequest>
export type ProposeWeekResult =
  | { status: 'completed'; slots: PlanSlotInput[] }
  | { status: Exclude<AgentTurnStatus, 'completed'> | 'invalid_result' | 'no_brief' | 'no_go' }

/** What a proposal sends, for main and for the panel that lists it: the ideas in use, shortlisted ones first. */
export const weekIdeas = (ideas: ResearchIdea[]): ResearchIdea[] =>
  (['shortlisted', 'saved'] as const).flatMap((status) => ideas.filter((idea) => idea.status === status))

/** And the slots of the week, also those whose post is in review or live. The slot of an archived draft no longer counts. */
export function weekSlots(slots: PlanSlot[], entries: EditorialEntry[], start: string, timeZone: string): PlanSlot[] {
  const formatter = wallTimeFormatter(timeZone)
  const days = new Set(weekDays(start))
  const drafts = new Set(entries.map(({ draftId }) => draftId))
  return slots.filter(({ draftId, planned }) =>
    (draftId === null || drafts.has(draftId)) && days.has(wallTime(formatter, planned.at).slice(0, 10)))
}
