import { z } from 'zod'
import { IPC } from '../shared/ipc'
import { createHandler, type IpcHandlers } from './ipc'
import type { AppLog } from './services/app-log'

/** Log viewer (YIN-66). Entries hold event codes only, and the file path stays in main. */
export function registerLogs(ipc: IpcHandlers, origins: readonly string[], log: Pick<AppLog, 'read'>): void {
  ipc.handle(IPC.readLogs, createHandler(origins, z.tuple([]), () => log.read()))
}
