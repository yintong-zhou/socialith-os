import { z } from 'zod'
import { brandReview } from '../shared/brand'
import { IPC } from '../shared/ipc'
import { ideaInput, ideaStatus } from '../shared/research'
import { createHandler, type IpcHandlers } from './ipc'
import { addResearchIdea, listResearchIdeas, setResearchIdeaStatus } from './services/research'
import type { Store } from './storage/store'
import { listBrandChecks, saveBrandReview } from './services/brand-research'
import { listComparisons } from './services/competitor-research'

export function registerResearch(ipc: IpcHandlers, origins: readonly string[], store: Store): void {
  const id = z.uuid()
  ipc.handle(IPC.listComparisons, createHandler(origins, z.tuple([id]), (workspaceId) => listComparisons(store, workspaceId)))
  ipc.handle(IPC.listResearchIdeas, createHandler(origins, z.tuple([id]), (workspaceId) =>
    listResearchIdeas(store, workspaceId)))
  ipc.handle(IPC.addResearchIdea, createHandler(origins, z.tuple([id, ideaInput]), (workspaceId, idea) =>
    addResearchIdea(store, workspaceId, idea)))
  ipc.handle(IPC.setResearchIdeaStatus, createHandler(origins, z.tuple([id, id, ideaStatus]), (workspaceId, ideaId, status) =>
    setResearchIdeaStatus(store, workspaceId, ideaId, status)))
  ipc.handle(IPC.listBrandChecks, createHandler(origins, z.tuple([]), () => listBrandChecks(store)))
  ipc.handle(IPC.saveBrandReview, createHandler(origins, z.tuple([id, brandReview]), (checkId, review) =>
    saveBrandReview(store, checkId, review)))
}
