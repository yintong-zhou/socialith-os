import { z } from 'zod'
import { editorialPlan, type EditorialEntry, type PlannedTime } from './editorial'
import { line, NICHE_LIMITS } from './niche'
import type { ResearchReference } from './research'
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
