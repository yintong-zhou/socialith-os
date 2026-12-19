import type { IpcMain } from 'electron'
import { z } from 'zod'
import { IPC } from '../shared/ipc'
import { ideaInput, ideaStatus } from '../shared/research'
import { createHandler } from './ipc'
import { ensureWorkspace, listWorkspaces } from './services/drafts'
import { addResearchIdea, listResearchIdeas, setResearchIdeaStatus } from './services/research'
import type { Store } from './storage/store'

export function registerResearch(ipc: IpcMain, origins: readonly string[], store: Store): void {
  const id = z.uuid()
  ipc.handle(IPC.listWorkspaces, createHandler(origins, z.tuple([]), () => listWorkspaces(store)))
  ipc.handle(IPC.createWorkspace, createHandler(origins, z.tuple([z.string().trim().min(1).max(100)]), (name) => {
    const workspace = ensureWorkspace(store, name)
    return { id: workspace.id, name: workspace.name }
  }))
  ipc.handle(IPC.listResearchIdeas, createHandler(origins, z.tuple([id]), (workspaceId) =>
    listResearchIdeas(store, workspaceId)))
  ipc.handle(IPC.addResearchIdea, createHandler(origins, z.tuple([id, ideaInput]), (workspaceId, idea) =>
    addResearchIdea(store, workspaceId, idea)))
  ipc.handle(IPC.setResearchIdeaStatus, createHandler(origins, z.tuple([id, id, ideaStatus]), (workspaceId, ideaId, status) =>
    setResearchIdeaStatus(store, workspaceId, ideaId, status)))
}
