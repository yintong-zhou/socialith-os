import { type BrowserWindow } from 'electron'
import { z } from 'zod'
import { confirmInApp } from './confirm'
import { accountInput } from '../shared/accounts'
import { IPC } from '../shared/ipc'
import { studioId, workspaceName } from '../shared/studio'
import { createHandler, type IpcHandlers } from './ipc'
import type { createMcpSettings } from './mcp/settings'
import { getWorkspace } from './services/drafts'
import { deleteWorkspace, listWorkspaces, removeAccount, renameWorkspace, saveAccount } from './services/workspaces'
import type { Store } from './storage/store'
import { studioResult } from './studio-ipc'

const confirmation = {
  en: {
    title: 'Delete workspace', cancel: 'Cancel', confirm: 'Delete workspace',
    message: (name: string) => `Delete the workspace ${name}?`,
    detail: 'This deletes its accounts, drafts, media, reviews, recorded posts with their metrics, research and strategy from this computer. It cannot be undone.\n\n' +
      'Nothing changes on Instagram. The MCP activity history, existing backups and Claude Code’s own transcripts stay.'
  },
  it: {
    title: 'Elimina workspace', cancel: 'Annulla', confirm: 'Elimina workspace',
    message: (name: string) => `Eliminare il workspace ${name}?`,
    detail: 'Vengono eliminati da questo computer i suoi account, bozze, media, revisioni, post registrati con le loro metriche, ricerche e strategia. Non si può annullare.\n\n' +
      'Su Instagram non cambia nulla. Restano la cronologia delle attività MCP, i backup esistenti e le trascrizioni di Claude Code.'
  }
}

/** Workspaces and their social accounts, for the operator only. MCP reads the name of its workspace and the handles of its accounts, and changes neither. Every change returns the new list. */
export function registerWorkspaces(
  ipc: IpcHandlers, origins: readonly string[], store: Store,
  mcp: Pick<ReturnType<typeof createMcpSettings>, 'release'>, window: () => BrowserWindow | null
): void {
  const bind = <Args extends z.ZodTuple>(channel: string, args: Args, run: (...args: z.output<Args>) => void): void =>
    ipc.handle(channel, createHandler(origins, args, (...input) => studioResult(() => {
      run(...input)
      return listWorkspaces(store)
    }, 'workspaceMissing')))

  bind(IPC.renameWorkspace, z.tuple([studioId, workspaceName]), (workspaceId, name) => renameWorkspace(store, workspaceId, name))
  bind(IPC.saveAccount, z.tuple([studioId, studioId.nullable(), accountInput]), (workspaceId, accountId, input) =>
    saveAccount(store, workspaceId, accountId, input))
  bind(IPC.removeAccount, z.tuple([studioId, studioId]), (workspaceId, accountId) => removeAccount(store, workspaceId, accountId))
  ipc.handle(IPC.deleteWorkspace, createHandler(origins, z.tuple([studioId, z.enum(['en', 'it'])]), (workspaceId, locale) =>
    studioResult(async () => {
      const { name } = getWorkspace(store, workspaceId)
      const owner = window()
      if (!owner) return null
      const labels = confirmation[locale]
      const allowed = await confirmInApp(owner, {
        title: labels.title, message: labels.message(name), detail: labels.detail,
        cancel: labels.cancel, confirm: labels.confirm, locale, danger: true
      })
      if (!allowed) return null
      await mcp.release(workspaceId)
      deleteWorkspace(store, workspaceId)
      return listWorkspaces(store)
    }, 'workspaceMissing')))
}
