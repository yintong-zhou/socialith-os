import type { IpcMain, IpcMainInvokeEvent } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'
import { registerProfile } from './profile-ipc'
import { createProfile, readProfile, updateProfile } from './services/profile'
import type { Store } from './storage/store'

vi.mock('./services/profile', () => ({
  readProfile: vi.fn(),
  createProfile: vi.fn(),
  updateProfile: vi.fn()
}))

const trusted = { senderFrame: { url: 'app://renderer/index.html', parent: null } } as IpcMainInvokeEvent
const untrusted = { senderFrame: { url: 'https://example.com/', parent: null } } as IpcMainInvokeEvent

function register() {
  vi.resetAllMocks()
  const handle = vi.fn<IpcMain['handle']>()
  const store = {} as Store
  registerProfile({ handle }, ['app://renderer'], store)
  return { handlers: new Map(handle.mock.calls), store }
}

describe('profile IPC', () => {
  it('passes validated profile operations to the local service', async () => {
    const { handlers, store } = register()
    vi.mocked(readProfile).mockReturnValue(null)
    vi.mocked(createProfile).mockReturnValue({ displayName: 'Northwind' })
    vi.mocked(updateProfile).mockReturnValue({ displayName: 'Contoso' })
    await expect(handlers.get(IPC.readProfile)!(trusted)).resolves.toBeNull()
    await expect(handlers.get(IPC.createProfile)!(trusted, ' Northwind ')).resolves.toEqual({ displayName: 'Northwind' })
    await expect(handlers.get(IPC.updateProfile)!(trusted, ' Contoso ')).resolves.toEqual({ displayName: 'Contoso' })
    expect(readProfile).toHaveBeenCalledWith(store)
    expect(createProfile).toHaveBeenCalledWith(store, 'Northwind')
    expect(updateProfile).toHaveBeenCalledWith(store, 'Contoso')
  })

  it('rejects invalid names and requests from outside the app before reading or writing', async () => {
    const { handlers } = register()
    await expect(handlers.get(IPC.readProfile)!(untrusted)).rejects.toThrow('Request refused')
    for (const channel of [IPC.createProfile, IPC.updateProfile]) {
      const handle = handlers.get(channel)!
      await expect(handle(untrusted, 'Valid')).rejects.toThrow('Request refused')
      await expect(handle(trusted, '   ')).rejects.toThrow('Invalid request')
      await expect(handle(trusted, 'x'.repeat(101))).rejects.toThrow('Invalid request')
    }
    expect(readProfile).not.toHaveBeenCalled()
    expect(createProfile).not.toHaveBeenCalled()
    expect(updateProfile).not.toHaveBeenCalled()
  })
})
