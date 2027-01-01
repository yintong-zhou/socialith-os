import { and, desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { accountHandle } from '../../shared/accounts'
import {
  MAX_ADDED_REELS, rankReels, reelInput, sameReel, type AddReelsResult, type CollectedReel, type RankedReel, type ReelInput, type UpdateReelResult
} from '../../shared/reels'
import { collectedReels as reels } from '../storage/schema'
import type { Database, Store } from '../storage/store'
import { getWorkspace, requireWorkspace, ServiceError } from './drafts'

const fields = {
  id: reels.id, account: reels.account, usualViews: reels.usualViews, views: reels.views, hook: reels.hook, followers: reels.followers,
  permalink: reels.permalink, publishedOn: reels.publishedOn, enteredAt: reels.enteredAt
}
const scoped = (workspaceId: string, reelId: string) => and(eq(reels.id, reelId), eq(reels.workspaceId, workspaceId))

const readReels = (db: Pick<Database, 'select'>, workspaceId: string): CollectedReel[] =>
  db.select(fields).from(reels).where(eq(reels.workspaceId, workspaceId)).orderBy(desc(reels.enteredAt), desc(reels.id)).all()

export function listReels(store: Store, workspaceId: string): CollectedReel[] {
  getWorkspace(store, workspaceId)
  return readReels(store.db, workspaceId)
}

export function addReels(store: Store, workspaceId: string, input: ReelInput[]): AddReelsResult {
  const rows = z.array(reelInput).max(MAX_ADDED_REELS).parse(input)
  return store.db.transaction((tx) => {
    requireWorkspace(tx, workspaceId)
    const seen: ReelInput[] = readReels(tx, workspaceId)
    const saved = seen.length
    const enteredAt = Date.now()
    for (const reel of rows) {
      if (seen.some((other) => sameReel(other, reel))) continue
      seen.push(reel)
      tx.insert(reels).values({ ...reel, workspaceId, enteredAt }).run()
    }
    return { added: seen.length - saved, reels: readReels(tx, workspaceId) }
  }, { behavior: 'immediate' })
}

export function updateReel(store: Store, workspaceId: string, reelId: string, input: ReelInput): UpdateReelResult {
  const reel = reelInput.parse(input)
  return store.db.transaction((tx) => {
    const saved = readReels(tx, workspaceId)
    const current = saved.find(({ id }) => id === reelId)
    if (!current) throw new ServiceError('NOT_FOUND', 'Reel not found')
    if (saved.some((other) => other !== current && sameReel(other, reel))) return { kind: 'duplicate' }
    // The date belongs to the figures: a corrected text, link or date does not make them newer.
    const changed = (['views', 'usualViews', 'followers'] as const).some((figure) => reel[figure] !== current[figure])
    tx.update(reels).set({ ...reel, ...(changed && { enteredAt: Date.now() }) }).where(scoped(workspaceId, reelId)).run()
    return { kind: 'saved', reels: readReels(tx, workspaceId) }
  }, { behavior: 'immediate' })
}

export function deleteReel(store: Store, workspaceId: string, reelId: string): CollectedReel[] {
  if (!store.db.delete(reels).where(scoped(workspaceId, reelId)).returning({ id: reels.id }).get()) throw new ServiceError('NOT_FOUND', 'Reel not found')
  return listReels(store, workspaceId)
}

/** An account without Reels is already as asked, so it is not an error. */
export function deleteAccountReels(store: Store, workspaceId: string, account: string): CollectedReel[] {
  store.db.delete(reels).where(and(eq(reels.workspaceId, workspaceId), eq(reels.account, accountHandle.parse(account)))).run()
  return listReels(store, workspaceId)
}

/** The Reels picked for a run, best first. One of another workspace, or without the usual views of its account, is refused. */
export function readPickedReels(store: Store, workspaceId: string, reelIds: readonly string[]): RankedReel[] {
  const picked = new Set(reelIds)
  const { ranked } = rankReels(readReels(store.db, workspaceId).filter(({ id }) => picked.has(id)))
  if (ranked.length !== picked.size) throw new ServiceError('INVALID_INPUT', 'Ranked Reel not found in workspace')
  return ranked
}
