import type { IpcMain } from 'electron'
import { z } from 'zod'
import { IPC } from '../shared/ipc'
import { displayNameSchema } from '../shared/profile'
import { createHandler } from './ipc'
import { createProfile, readProfile, updateProfile } from './services/profile'
import type { Store } from './storage/store'

export function registerProfile(ipc: Pick<IpcMain, 'handle'>, origins: readonly string[], store: Store): void {
  const name = z.tuple([displayNameSchema])
  ipc.handle(IPC.readProfile, createHandler(origins, z.tuple([]), () => readProfile(store)))
  ipc.handle(IPC.createProfile, createHandler(origins, name, (value) => createProfile(store, value)))
  ipc.handle(IPC.updateProfile, createHandler(origins, name, (value) => updateProfile(store, value)))
}
