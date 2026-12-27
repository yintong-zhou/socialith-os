import { app, clipboard, type BrowserWindow } from 'electron'
import { z } from 'zod'
import { confirmInApp } from './confirm'
import { editorialDecision, editorialDraftRef, editorialPlan, editorialReviewRef, type PlannedTime } from '../shared/editorial'
import { IPC } from '../shared/ipc'
import { planSlotInput } from '../shared/plan'
import { studioId } from '../shared/studio'
import { createHandler, type IpcHandlers } from './ipc'
import { archiveDraft, getWorkspace, listArchivedDrafts, restoreDraft } from './services/drafts'
import {
  approvedCaption, decideEditorialReview, exportApprovedPackage, listEditorialCalendar, readEditorialDetail, submitEditorialReview, type ApprovalDetails
} from './services/editorial'
import { deletePlanSlot, listPlanSlots, savePlanSlot } from './services/plan-slots'
import { chooseStudioPath, studioResult } from './studio-ipc'
import type { Store } from './storage/store'

const confirmation = {
  en: {
    title: 'Editorial approval', cancel: 'Cancel', approve: 'Approve version',
    message: (workspace: string, revision: number, account: string | null) =>
      `Approve version ${revision} for manual Instagram publishing${account ? ` as @${account}` : ''} in ${workspace}?`,
    unscheduled: 'No planned time'
  },
  it: {
    title: 'Approvazione editoriale', cancel: 'Annulla', approve: 'Approva versione',
    message: (workspace: string, revision: number, account: string | null) =>
      `Approvare la versione ${revision} per la pubblicazione manuale su Instagram${account ? ` come @${account}` : ''} in ${workspace}?`,
    unscheduled: 'Nessun orario previsto'
  }
}

const slotDeletion = {
  en: { title: 'Delete slot', message: 'Delete this planned slot?', final: 'It cannot be undone.', cancel: 'Cancel', confirm: 'Delete slot' },
  it: { title: 'Elimina slot', message: 'Eliminare questo slot pianificato?', final: 'Non si può annullare.', cancel: 'Annulla', confirm: 'Elimina slot' }
}

function plannedText({ at, timeZone }: PlannedTime, locale: keyof typeof confirmation): string {
  return new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(at) + ` (${timeZone})`
}

async function confirmSlotDeletion(
  owner: BrowserWindow | null, locale: keyof typeof slotDeletion, { planned, angle }: { planned: PlannedTime; angle: string }
): Promise<boolean> {
  if (!owner) return false
  const { final, ...labels } = slotDeletion[locale]
  return confirmInApp(owner, { ...labels, detail: `${plannedText(planned, locale)}\n${angle}\n\n${final}`, locale, danger: true })
}

async function confirmEditorialApproval(
  owner: BrowserWindow | null, locale: keyof typeof confirmation, { workspaceName, account, version, planned }: ApprovalDetails
): Promise<boolean> {
  if (!owner) return false
  const labels = confirmation[locale]
  const time = planned ? plannedText(planned, locale) : labels.unscheduled
  return confirmInApp(owner, {
    title: labels.title, message: labels.message(workspaceName, version.number, account),
    detail: `${time}\n\n${version.caption.slice(0, 240)}`,
    cancel: labels.cancel, confirm: labels.approve, locale
  })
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
  ipc.handle(IPC.deletePlanSlot, createHandler(origins, z.tuple([studioId, studioId, z.enum(['en', 'it'])]), (workspaceId, slotId, locale) =>
    studioResult(() => deletePlanSlot(store, workspaceId, slotId, (slot) => confirmSlotDeletion(window(), locale, slot)))))
  ipc.handle(IPC.readEditorialDetail, createHandler(origins, z.tuple([studioId, studioId]), (workspaceId, draftId) =>
    studioResult(() => readEditorialDetail(store, workspaceId, draftId))))
  ipc.handle(IPC.submitEditorialReview, createHandler(origins, z.tuple([studioId, editorialDraftRef, editorialPlan, studioId.nullable()]),
    (workspaceId, ref, plan, accountId) => studioResult(() => submitEditorialReview(store, workspaceId, ref, plan, accountId))))
  ipc.handle(IPC.decideEditorialReview, createHandler(origins, z.tuple([studioId, editorialReviewRef, editorialDecision, z.enum(['en', 'it'])]),
    (workspaceId, ref, decision, locale) => studioResult(() =>
      decideEditorialReview(store, workspaceId, ref, decision, (details) => confirmEditorialApproval(window(), locale, details)))))
  ipc.handle(IPC.exportApprovedPackage, createHandler(origins, z.tuple([studioId, editorialReviewRef]), (workspaceId, ref) =>
    studioResult(() => exportApprovedPackage(store, workspaceId, ref, () =>
      chooseStudioPath(window(), { properties: ['openDirectory', 'createDirectory'], defaultPath: app.getPath('documents') })))))
  ipc.handle(IPC.copyApprovedCaption, createHandler(origins, z.tuple([studioId, editorialReviewRef]), (workspaceId, ref) =>
    studioResult(async () => {
      await clipboard.writeText(approvedCaption(store, workspaceId, ref))
      return true as const
    })))
  ipc.handle(IPC.archiveDraft, createHandler(origins, z.tuple([studioId, studioId]), (workspaceId, draftId) => studioResult(() => {
    archiveDraft(store, workspaceId, draftId)
    return true as const
  })))
  ipc.handle(IPC.listArchivedDrafts, createHandler(origins, z.tuple([studioId]), (workspaceId) => studioResult(() => {
    getWorkspace(store, workspaceId)
    return listArchivedDrafts(store, workspaceId)
  }, 'workspaceMissing')))
  ipc.handle(IPC.restoreDraft, createHandler(origins, z.tuple([studioId, studioId]), (workspaceId, draftId) => studioResult(() => {
    restoreDraft(store, workspaceId, draftId)
    return readEditorialDetail(store, workspaceId, draftId)
  })))
}
