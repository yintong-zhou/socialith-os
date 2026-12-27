import type { IpcMain, IpcMainInvokeEvent } from 'electron'
import { expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'
import { registerSkills } from './skills-ipc'
import { listPinnedSkills, setSkillEnabled } from './skills/catalog'
import { listInstalledSkills } from './skills/installed'
import type { Store } from './storage/store'

vi.mock('./skills/catalog', () => ({ listPinnedSkills: vi.fn(() => []), setSkillEnabled: vi.fn() }))
vi.mock('./skills/installed', () => ({ listInstalledSkills: vi.fn(async () => ({ claude: [], codex: [] })) }))

it('serves the trusted page only and takes the name of a pinned skill, never a path', async () => {
  const handle = vi.fn<IpcMain['handle']>()
  const store = {} as Store
  registerSkills({ handle }, ['app://renderer'], store)
  const call = (channel: string, url: string, ...input: unknown[]) =>
    new Map(handle.mock.calls).get(channel)!({ senderFrame: { url, parent: null } } as IpcMainInvokeEvent, ...input) as Promise<unknown>
  const page = 'app://renderer/index.html'
  const skill = { sourceId: 'instagram-agent-skill', skillName: 'ig-dm' }

  for (const [channel, ...input] of [[IPC.listPinnedSkills], [IPC.listInstalledSkills], [IPC.setSkillEnabled, skill, false]] as const) {
    await expect(call(channel, 'https://example.com/', ...input)).rejects.toThrow('Request refused')
  }
  for (const input of [[], [{ ...skill, skillName: '../ig-dm' }, false], [{ ...skill, path: 'C:\\' }, false], [skill, 'false']]) {
    await expect(call(IPC.setSkillEnabled, page, ...input)).rejects.toThrow('Invalid request')
  }
  await expect(call(IPC.listInstalledSkills, page, 'C:\\')).rejects.toThrow('Invalid request')
  for (const service of [listPinnedSkills, listInstalledSkills, setSkillEnabled]) expect(service).not.toHaveBeenCalled()

  await expect(call(IPC.listPinnedSkills, page)).resolves.toEqual([])
  await expect(call(IPC.listInstalledSkills, page)).resolves.toEqual({ claude: [], codex: [] })
  await call(IPC.setSkillEnabled, page, skill, false)
  expect(setSkillEnabled).toHaveBeenCalledWith(store, expect.stringMatching(/skills$/), skill, false)
})
