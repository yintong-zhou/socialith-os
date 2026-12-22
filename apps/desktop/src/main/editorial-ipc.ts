import { app, dialog, type BrowserWindow } from 'electron'
import { z } from 'zod'
import { editorialDecision, editorialDraftRef, editorialPlan, editorialReviewRef, type PlannedTime } from '../shared/editorial'
import { IPC } from '../shared/ipc'
import { planSlotInput } from '../shared/plan'
import { studioId, type StudioVersion } from '../shared/studio'
import { createHandler, type IpcHandlers } from './ipc'
import { decideEditorialReview, exportApprovedPackage, listEditorialCalendar, readEditorialDetail, submitEditorialReview } from './services/editorial'
import { deletePlanSlot, listPlanSlots, savePlanSlot } from './services/plan-slots'
import { chooseStudioPath, studioResult } from './studio-ipc'
import type { Store } from './storage/store'

const confirmation = {
  en: {
    title: 'Editorial approval', cancel: 'Cancel', approve: 'Approve version',
    message: (workspace: string, revision: number) => `Approve version ${revision} for manual Instagram publishing in ${workspace}?`,
    unscheduled: 'No planned time'
  },
  it: {
    title: 'Approvazione editoriale', cancel: 'Annulla', approve: 'Approva versione',
    message: (workspace: string, revision: number) => `Approvare la versione ${revision} per la pubblicazione manuale su Instagram in ${workspace}?`,
    unscheduled: 'Nessun orario previsto'
  }
}

async function confirmEditorialApproval(
  owner: BrowserWindow | null, locale: keyof typeof confirmation,
  { workspaceName, version, planned }: { workspaceName: string; version: StudioVersion; planned: PlannedTime | null }
): Promise<boolean> {
  if (!owner) return false
  const labels = confirmation[locale]
  const time = planned ? new Intl.DateTimeFormat(locale, {
    timeZone: planned.timeZone, dateStyle: 'medium', timeStyle: 'short'
  }).format(planned.at) + ` (${planned.timeZone})` : labels.unscheduled
  const result = await dialog.showMessageBox(owner, {
    type: 'question', title: labels.title, message: labels.message(workspaceName, version.number),
    detail: `${time}\n\n${version.caption.slice(0, 240)}`,
    buttons: [labels.cancel, labels.approve], defaultId: 0, cancelId: 0, noLink: true
  })
  return result.response === 1 && !owner.isDestroyed()
}

export function registerEditorial(
  ipc: IpcHandlers, origins: readonly string[], store: Store, window: () => BrowserWindow | null
): void {
  ipc.handle(IPC.listEditorialCalendar, createHandler(origins, z.tuple([studioId]), (workspaceId) =>
    studioResult(() => listEditorialCalendar(store, workspaceId), 'workspaceMissing')))
  ipc.handle(IPC.listPlanSlots, createHandler(origins, z.tuple([studioId]), (workspaceId) =>
    studioResult(() => listPlanSlots(store, workspaceId), 'workspaceMissing')))
  ipc.handle(IPC.savePlanSlot, createHandler(origins, z.tuple([studioId, studioId.nullable(), planSlotInput]), (workspaceId, slotId, input) =>
    studioResult(() => savePlanSlot(store, workspaceId, slotId, input), 'workspaceMissing')))
  ipc.handle(IPC.deletePlanSlot, createHandler(origins, z.tuple([studioId, studioId]), (workspaceId, slotId) =>
    studioResult(() => deletePlanSlot(store, workspaceId, slotId))))
  ipc.handle(IPC.readEditorialDetail, createHandler(origins, z.tuple([studioId, studioId]), (workspaceId, draftId) =>
    studioResult(() => readEditorialDetail(store, workspaceId, draftId))))
  ipc.handle(IPC.submitEditorialReview, createHandler(origins, z.tuple([studioId, editorialDraftRef, editorialPlan]), (workspaceId, ref, plan) =>
    studioResult(() => submitEditorialReview(store, workspaceId, ref, plan))))
  ipc.handle(IPC.decideEditorialReview, createHandler(origins, z.tuple([studioId, editorialReviewRef, editorialDecision, z.enum(['en', 'it'])]),
    (workspaceId, ref, decision, locale) => studioResult(() =>
      decideEditorialReview(store, workspaceId, ref, decision, (details) => confirmEditorialApproval(window(), locale, details)))))
  ipc.handle(IPC.exportApprovedPackage, createHandler(origins, z.tuple([studioId, editorialReviewRef]), (workspaceId, ref) =>
    studioResult(() => exportApprovedPackage(store, workspaceId, ref, () =>
      chooseStudioPath(window(), { properties: ['openDirectory', 'createDirectory'], defaultPath: app.getPath('documents') })))))
}
