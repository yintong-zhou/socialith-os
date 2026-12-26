import { homedir } from 'node:os'
import { z } from 'zod'
import { IPC } from '../shared/ipc'
import { createHandler, type IpcHandlers } from './ipc'
import { listPinnedSkills, setSkillEnabled } from './skills/catalog'
import { listInstalledSkills } from './skills/installed'
import { bundledSkillsRoot, skillInstructionsInput } from './skills/registry'
import type { Store } from './storage/store'

/** Settings › Skills (YIN-79). The renderer names a pinned skill and never a path. */
export function registerSkills(ipc: IpcHandlers, origins: readonly string[], store: Store): void {
  ipc.handle(IPC.listPinnedSkills, createHandler(origins, z.tuple([]), async () => listPinnedSkills(store, await bundledSkillsRoot())))
  ipc.handle(IPC.setSkillEnabled, createHandler(origins, z.tuple([skillInstructionsInput, z.boolean()]),
    async (skill, enabled) => setSkillEnabled(store, await bundledSkillsRoot(), skill, enabled)))
  // The usual profiles of the CLIs, like the usual accounts in Settings › AI providers. The app's AI runs start with skills off.
  ipc.handle(IPC.listInstalledSkills, createHandler(origins, z.tuple([]), () => listInstalledSkills(homedir())))
}
