import { z } from 'zod'
import { IPC } from '../shared/ipc'
import { createHandler, type IpcHandlers } from './ipc'
import type { RunTracker } from './services/run-tracker'

/** Progress and history of running work (YIN-78). Updates go out through the tracker's `publish`. */
export function registerActivity(ipc: IpcHandlers, origins: readonly string[], runs: Pick<RunTracker, 'list' | 'cancel'>): void {
  ipc.handle(IPC.listRuns, createHandler(origins, z.tuple([z.uuid().nullable()]), (workspaceId) => runs.list(workspaceId)))
  ipc.handle(IPC.cancelRun, createHandler(origins, z.tuple([z.uuid()]), (id) => runs.cancel(id)))
}
