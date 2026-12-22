import type { IpcMain } from 'electron'
import { z } from 'zod'
import { newPasswordSchema, passwordSchema } from '../shared/app-lock'
import { IPC } from '../shared/ipc'
import { createHandler } from './ipc'
import type { AppLock } from './services/app-lock'

export function registerAppLock(ipc: Pick<IpcMain, 'handle'>, origins: readonly string[], lock: AppLock): void {
  // Only these two run while the app is locked.
  const whileLocked = { whileLocked: true }
  ipc.handle(IPC.appLockStatus, createHandler(origins, z.tuple([]), () => lock.status(), whileLocked))
  ipc.handle(IPC.unlockApp, createHandler(origins, z.tuple([passwordSchema]), (password) => lock.unlock(password), whileLocked))
  ipc.handle(IPC.signOut, createHandler(origins, z.tuple([]), () => lock.signOut()))
  ipc.handle(IPC.setAppPassword, createHandler(origins, z.tuple([passwordSchema.nullable(), newPasswordSchema]),
    (current, next) => lock.setPassword(current, next)))
  ipc.handle(IPC.removeAppPassword, createHandler(origins, z.tuple([passwordSchema]), (current) => lock.removePassword(current)))
}
