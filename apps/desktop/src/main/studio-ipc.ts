import { app, dialog, type BrowserWindow, type OpenDialogOptions } from 'electron'
import { z } from 'zod'
import { IPC } from '../shared/ipc'
import { saveTemplateInput, studioDraftFields, studioId, workspaceName, type StudioError, type StudioResult } from '../shared/studio'
import { studioRenderInput } from '../shared/studio-render'
import { createHandler, unexpectedFailure, type IpcHandlers } from './ipc'
import { ensureWorkspace, getWorkspace, listDraftVersions, reviseDraft, ServiceError } from './services/drafts'
import { createStudioDraft, exportStudioPackage, prepareStudioPackage, readStudioLibrary, saveStudioTemplate, studioAsset } from './services/studio'
import { importStudioAsset, readStudioPreview, StudioFailure } from './services/studio-media'
import { createStudioRenderer } from './services/studio-render'
import type { RunTracker } from './services/run-tracker'
import { listWorkspaces } from './services/workspaces'
import type { Store } from './storage/store'

export async function studioResult<T>(run: () => T | Promise<T>, missing: StudioError = 'draftMissing'): Promise<StudioResult<T>> {
  try {
    return { ok: true, value: await run() }
  } catch (error) {
    if (error instanceof StudioFailure) return { ok: false, error: error.code }
    if (error instanceof ServiceError) {
      if (error.code === 'CONFLICT') return { ok: false, error: 'draftChanged' }
      if (error.code === 'ARCHIVED') return { ok: false, error: 'draftArchived' }
      if (error.code === 'NOT_FOUND') return { ok: false, error: missing }
    }
    return unexpectedFailure({ ok: false, error: 'operationFailed' }, error)
  }
}

export async function chooseStudioPath(owner: BrowserWindow | null, options: OpenDialogOptions): Promise<string | undefined> {
  if (!owner) return
  const result = await dialog.showOpenDialog(owner, options)
  if (!result.canceled) return result.filePaths[0]
}

export function registerStudio(
  ipc: IpcHandlers, origins: readonly string[], store: Store, window: () => BrowserWindow | null, runs: Pick<RunTracker, 'track'>
): void {
  const bind = <Args extends z.ZodTuple, Output>(
    channel: string, args: Args, run: (...args: z.output<Args>) => Output | Promise<Output>
  ): void => ipc.handle(channel, createHandler(origins, args, run))
  const render = createStudioRenderer(store, process.env['SOCIALITH_RENDER_FFMPEG'])

  bind(IPC.listStudioWorkspaces, z.tuple([]), () => listWorkspaces(store))
  bind(IPC.createStudioWorkspace, z.tuple([workspaceName]), (name) => {
    const { id } = ensureWorkspace(store, name)
    return listWorkspaces(store).find((workspace) => workspace.id === id)!
  })
  bind(IPC.readStudioLibrary, z.tuple([studioId]), (workspaceId) =>
    studioResult(() => readStudioLibrary(store, workspaceId), 'workspaceMissing'))
  bind(IPC.readStudioVersions, z.tuple([studioId, studioId]), (workspaceId, draftId) =>
    studioResult(() => listDraftVersions(store, workspaceId, draftId)))
  const draftRef = z.strictObject({ id: studioId, versionId: studioId }).nullable()
  bind(IPC.saveStudioDraft, z.tuple([studioId, draftRef, studioDraftFields, studioId.optional(), studioId.optional()])
    .refine(([, draft, , ideaId, slotId]) => draft === null || (ideaId === undefined && slotId === undefined)), (workspaceId, draft, fields, ideaId, slotId) =>
    studioResult(() => draft
      ? reviseDraft(store, workspaceId, { ...fields, draftId: draft.id, expectedVersionId: draft.versionId })
      : createStudioDraft(store, workspaceId, fields, ideaId, slotId), draft ? 'draftMissing' : 'workspaceMissing'))
  bind(IPC.saveStudioTemplate, z.tuple([studioId, saveTemplateInput]), (workspaceId, input) =>
    studioResult(() => saveStudioTemplate(store, workspaceId, input), 'workspaceMissing'))
  bind(IPC.readStudioPreview, z.tuple([studioId, studioId]), (workspaceId, assetId) =>
    studioResult(() => readStudioPreview(store, workspaceId, assetId)))
  bind(IPC.renderStudioMedia, z.tuple([z.uuid(), studioId, studioRenderInput]), (runId, workspaceId, input) =>
    runs.track({ id: runId, kind: 'render', workspaceId, provider: null, model: null },
      (report, signal) => studioResult(() => render(workspaceId, input, report, signal), 'workspaceMissing'),
      { outcome: (result) => result.ok ? 'completed' : result.error === 'renderCancelled' ? 'cancelled'
        : result.error === 'renderFailed' || result.error === 'operationFailed' ? 'failed' : 'refused' }))
  bind(IPC.importStudioAsset, z.tuple([studioId]), (workspaceId) => studioResult(async () => {
    getWorkspace(store, workspaceId)
    const path = await chooseStudioPath(window(), {
      properties: ['openFile'],
      filters: [{ name: 'JPEG, PNG, MP4', extensions: ['jpg', 'jpeg', 'png', 'mp4'] }]
    })
    return path ? studioAsset(await importStudioAsset(store, workspaceId, path)) : null
  }, 'workspaceMissing'))
  bind(IPC.exportStudioPackage, z.tuple([studioId, studioId, studioId]), (workspaceId, draftId, versionId) =>
    studioResult(async () => {
      const prepared = await prepareStudioPackage(store, workspaceId, draftId, versionId)
      const directory = await chooseStudioPath(window(), { properties: ['openDirectory', 'createDirectory'], defaultPath: app.getPath('documents') })
      return directory ? exportStudioPackage(store, prepared, directory) : null
    }))
}
