import { z } from 'zod'
import { accountHandle } from '../shared/accounts'
import { brandReview } from '../shared/brand'
import { IPC } from '../shared/ipc'
import { MAX_ADDED_REELS, reelInput } from '../shared/reels'
import { ideaInput, ideaStatus } from '../shared/research'
import { createHandler, type IpcHandlers } from './ipc'
import { addReels, deleteAccountReels, deleteReel, listReels, updateReel } from './services/reels'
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
  ipc.handle(IPC.listReels, createHandler(origins, z.tuple([id]), (workspaceId) => listReels(store, workspaceId)))
  ipc.handle(IPC.addReels, createHandler(origins, z.tuple([id, z.array(reelInput).max(MAX_ADDED_REELS)]), (workspaceId, reels) =>
    addReels(store, workspaceId, reels)))
  ipc.handle(IPC.updateReel, createHandler(origins, z.tuple([id, id, reelInput]), (workspaceId, reelId, reel) =>
    updateReel(store, workspaceId, reelId, reel)))
  ipc.handle(IPC.deleteReel, createHandler(origins, z.tuple([id, id]), (workspaceId, reelId) => deleteReel(store, workspaceId, reelId)))
  ipc.handle(IPC.deleteAccountReels, createHandler(origins, z.tuple([id, accountHandle]), (workspaceId, account) =>
    deleteAccountReels(store, workspaceId, account)))
  ipc.handle(IPC.listBrandChecks, createHandler(origins, z.tuple([]), () => listBrandChecks(store)))
  ipc.handle(IPC.saveBrandReview, createHandler(origins, z.tuple([id, brandReview]), (checkId, review) =>
    saveBrandReview(store, checkId, review)))
}
