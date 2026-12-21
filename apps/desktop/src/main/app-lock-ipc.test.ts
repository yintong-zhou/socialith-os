import type { IpcMain, IpcMainInvokeEvent } from 'electron'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'
import { registerAppLock } from './app-lock-ipc'
import { setLockCheck } from './ipc'
import { registerProfile } from './profile-ipc'
import type { AppLock } from './services/app-lock'
import { readProfile } from './services/profile'
import type { Store } from './storage/store'

vi.mock('./services/profile', () => ({ readProfile: vi.fn(() => null), createProfile: vi.fn(), updateProfile: vi.fn() }))

const trusted = { senderFrame: { url: 'app://renderer/index.html', parent: null } } as IpcMainInvokeEvent

function setup() {
  let locked = true
  const lock = {
    isLocked: () => locked,
    status: () => ({ hasPassword: true, locked }),
    unlock: vi.fn(async (password: string) => {
      if (password !== 'right password') return 'wrong' as const
      locked = false
      return 'unlocked' as const
    }),
    setPassword: vi.fn(async () => 'saved' as const),
    removePassword: vi.fn(async () => 'removed' as const)
  } satisfies AppLock
  setLockCheck(lock.isLocked)
  const handle = vi.fn<IpcMain['handle']>()
  registerAppLock({ handle }, ['app://renderer'], lock)
  registerProfile({ handle }, ['app://renderer'], {} as Store)
  return { lock, handlers: new Map(handle.mock.calls) }
}

afterEach(() => setLockCheck(() => false))

describe('app lock IPC', () => {
  it('refuses every other channel in main until the app is unlocked', async () => {
    const { lock, handlers } = setup()
    await expect(handlers.get(IPC.readProfile)!(trusted)).rejects.toThrow('App locked')
    await expect(handlers.get(IPC.setAppPassword)!(trusted, null, 'new password')).rejects.toThrow('App locked')
    expect(readProfile).not.toHaveBeenCalled()
    expect(lock.setPassword).not.toHaveBeenCalled()

    await expect(handlers.get(IPC.appLockStatus)!(trusted)).resolves.toEqual({ hasPassword: true, locked: true })
    await expect(handlers.get(IPC.unlockApp)!(trusted, 'nope')).resolves.toBe('wrong')
    await expect(handlers.get(IPC.readProfile)!(trusted)).rejects.toThrow('App locked')
    await expect(handlers.get(IPC.unlockApp)!(trusted, 'right password')).resolves.toBe('unlocked')
    await expect(handlers.get(IPC.readProfile)!(trusted)).resolves.toBeNull()
  })

  it('validates passwords without trimming them', async () => {
    const { lock, handlers } = setup()
    await handlers.get(IPC.unlockApp)!(trusted, 'right password')
    await expect(handlers.get(IPC.setAppPassword)!(trusted, null, 'short')).rejects.toThrow('Invalid request')
    await expect(handlers.get(IPC.setAppPassword)!(trusted, null, 'x'.repeat(257))).rejects.toThrow('Invalid request')
    await expect(handlers.get(IPC.unlockApp)!(trusted, '')).rejects.toThrow('Invalid request')
    await expect(handlers.get(IPC.setAppPassword)!(trusted, ' old ', ' new pass ')).resolves.toBe('saved')
    expect(lock.setPassword).toHaveBeenCalledWith(' old ', ' new pass ')
  })
})
