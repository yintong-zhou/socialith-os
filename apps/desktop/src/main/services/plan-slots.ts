import { and, asc, eq, isNull } from 'drizzle-orm'
import type { PlannedTime } from '../../shared/editorial'
import type { PlanSlot, PlanSlotInput } from '../../shared/plan'
import { nicheBriefs, planSlots, researchIdeas } from '../storage/schema'
import type { Database, Store } from '../storage/store'
import { getWorkspace, requireWorkspace } from './drafts'
import { resolvePlannedTime } from './editorial-time'
import { researchReferenceFields } from './research'
import { StudioFailure } from './studio-media'

type Reader = Pick<Database, 'select'>
type Writer = Pick<Database, 'update'>

const scoped = (workspaceId: string, slotId: string) => and(eq(planSlots.id, slotId), eq(planSlots.workspaceId, workspaceId))
const ofDraft = (workspaceId: string, draftId: string) => and(eq(planSlots.draftId, draftId), eq(planSlots.workspaceId, workspaceId))

export function listPlanSlots(store: Store, workspaceId: string): PlanSlot[] {
  getWorkspace(store, workspaceId)
  return store.db.select({ slot: planSlots, idea: researchReferenceFields }).from(planSlots)
    .leftJoin(researchIdeas, and(eq(researchIdeas.id, planSlots.ideaId), eq(researchIdeas.workspaceId, planSlots.workspaceId)))
    .where(eq(planSlots.workspaceId, workspaceId)).orderBy(asc(planSlots.plannedAt), asc(planSlots.id)).all()
    .map(({ slot: { id, plannedAt, timeZone, pillar, recurringFormat, postType, angle, draftId }, idea }) =>
      ({ id, planned: { at: plannedAt, timeZone }, pillar, recurringFormat, postType, angle, idea, draftId }))
}

export function requireSlot(db: Reader, workspaceId: string, slotId: string): typeof planSlots.$inferSelect {
  const slot = db.select().from(planSlots).where(scoped(workspaceId, slotId)).get()
  if (!slot) throw new StudioFailure('slotMissing')
  return slot
}

/** Adds a slot, or changes the one named by `slotId`. Pillar and recurring format come from the brief, stay as they were, or are empty. */
export function savePlanSlot(store: Store, workspaceId: string, slotId: string | null, input: PlanSlotInput): PlanSlot {
  const planned = resolvePlannedTime(input.planned)!
  const { pillar, recurringFormat, postType, angle, ideaId } = input
  const saved = store.db.transaction((tx) => {
    requireWorkspace(tx, workspaceId)
    const current = slotId ? requireSlot(tx, workspaceId, slotId) : undefined
    const brief = tx.select({ pillars: nicheBriefs.pillars, formats: nicheBriefs.formats }).from(nicheBriefs)
      .where(eq(nicheBriefs.workspaceId, workspaceId)).get()
    if ((pillar && pillar !== current?.pillar && !brief?.pillars.includes(pillar)) ||
        (recurringFormat && recurringFormat !== current?.recurringFormat && !brief?.formats.some(({ name }) => name === recurringFormat))) {
      throw new StudioFailure('slotOutsideBrief')
    }
    // The first save handed the idea and the post type to the draft.
    if (current?.draftId && (ideaId !== current.ideaId || postType !== current.postType)) throw new StudioFailure('slotHasDraft')
    if (ideaId && !tx.select({ id: researchIdeas.id }).from(researchIdeas)
      .where(and(eq(researchIdeas.id, ideaId), eq(researchIdeas.workspaceId, workspaceId))).get()) throw new StudioFailure('ideaMissing')
    const values = { plannedAt: planned.at, timeZone: planned.timeZone, pillar, recurringFormat, postType, angle, ideaId }
    return current
      ? tx.update(planSlots).set(values).where(scoped(workspaceId, current.id)).returning({ id: planSlots.id }).get()!
      : tx.insert(planSlots).values({ workspaceId, ...values }).returning({ id: planSlots.id }).get()
  }, { behavior: 'immediate' })
  return listPlanSlots(store, workspaceId).find(({ id }) => id === saved.id)!
}

/** A slot with a draft stays: it holds the draft's pillar and recurring format. */
function requireFreeSlot(db: Reader, workspaceId: string, slotId: string): typeof planSlots.$inferSelect {
  const slot = requireSlot(db, workspaceId, slotId)
  if (slot.draftId) throw new StudioFailure('slotHasDraft')
  return slot
}

/** Deletes a free slot once the operator confirms. False when they decline. */
export async function deletePlanSlot(
  store: Store, workspaceId: string, slotId: string, confirm: (slot: { planned: PlannedTime; angle: string }) => Promise<boolean>
): Promise<boolean> {
  const { plannedAt, timeZone, angle } = requireFreeSlot(store.db, workspaceId, slotId)
  if (!await confirm({ planned: { at: plannedAt, timeZone }, angle })) return false
  store.db.transaction((tx) => {
    // The slot may have changed while the confirmation was open.
    requireFreeSlot(tx, workspaceId, slotId)
    tx.delete(planSlots).where(scoped(workspaceId, slotId)).run()
  }, { behavior: 'immediate' })
  return true
}

/** Gives a free slot its draft. Call it in the transaction that creates the draft: a slot that is gone or taken cancels both. */
export function fillPlanSlot(db: Writer, workspaceId: string, slotId: string, draftId: string): void {
  const filled = db.update(planSlots).set({ draftId }).where(and(scoped(workspaceId, slotId), isNull(planSlots.draftId)))
    .returning({ id: planSlots.id }).get()
  if (!filled) throw new StudioFailure('slotUnavailable')
}

/** The time the review dialog suggests for a draft that fills a slot. */
export function slotTime(db: Reader, workspaceId: string, draftId: string): PlannedTime | null {
  return db.select({ at: planSlots.plannedAt, timeZone: planSlots.timeZone }).from(planSlots).where(ofDraft(workspaceId, draftId)).get() ?? null
}

/** The slot follows the time sent to review, so a draft edited afterwards returns to the day the operator last chose. */
export function moveSlotOfDraft(db: Writer, workspaceId: string, draftId: string, { at, timeZone }: PlannedTime): void {
  db.update(planSlots).set({ plannedAt: at, timeZone }).where(ofDraft(workspaceId, draftId)).run()
}
