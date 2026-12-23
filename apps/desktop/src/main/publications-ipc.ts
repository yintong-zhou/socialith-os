import { z } from 'zod'
import { IPC } from '../shared/ipc'
import { publicationInput, snapshotInput } from '../shared/publications'
import { studioId } from '../shared/studio'
import { createHandler, type IpcHandlers } from './ipc'
import { listPublications, recordPublication, removePublication, saveMetricSnapshot, setPublicationAccount, setPublicationBoosted } from './services/publications'
import type { Store } from './storage/store'
import { studioResult } from './studio-ipc'

/** Operator records only (YIN-49). Nothing here publishes or reads a remote address. MCP can read the posts (services/analytics.ts), never change them. */
export function registerPublications(ipc: IpcHandlers, origins: readonly string[], store: Store): void {
  const bind = <Args extends z.ZodTuple, Output>(channel: string, args: Args, run: (...args: z.output<Args>) => Output): void =>
    ipc.handle(channel, createHandler(origins, args, (...input) => studioResult(() => run(...input), 'workspaceMissing')))

  bind(IPC.listPublications, z.tuple([studioId]), (workspaceId) => listPublications(store, workspaceId))
  bind(IPC.recordPublication, z.tuple([studioId, publicationInput]), (workspaceId, input) => recordPublication(store, workspaceId, input))
  bind(IPC.removePublication, z.tuple([studioId, studioId]), (workspaceId, id) => removePublication(store, workspaceId, id))
  bind(IPC.setPublicationBoosted, z.tuple([studioId, studioId, z.boolean()]), (workspaceId, id, boosted) =>
    setPublicationBoosted(store, workspaceId, id, boosted))
  bind(IPC.setPublicationAccount, z.tuple([studioId, studioId, studioId.nullable()]), (workspaceId, id, accountId) =>
    setPublicationAccount(store, workspaceId, id, accountId))
  bind(IPC.saveMetricSnapshot, z.tuple([studioId, snapshotInput]), (workspaceId, input) => saveMetricSnapshot(store, workspaceId, input))
}
