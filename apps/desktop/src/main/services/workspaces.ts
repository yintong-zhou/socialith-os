import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { and, asc, eq, ne } from 'drizzle-orm'
import type { AccountInput } from '../../shared/accounts'
import type { StudioWorkspace } from '../../shared/studio'
import { socialAccounts, uuidv7, workspaces } from '../storage/schema'
import type { Database, Store } from '../storage/store'
import { requireWorkspace } from './drafts'
import { StudioFailure } from './studio-media'

/** Folders in the data folder with one subfolder per workspace: assets, and the Claude Code working directory (ADR 0005). */
const WORKSPACE_FOLDERS = ['workspaces', 'claude-sessions']
/** What Windows reports when a file in the folder is open or a process runs in it. */
const LOCKED = ['EBUSY', 'EPERM', 'EACCES']

export function listWorkspaces(store: Store): StudioWorkspace[] {
  const accounts = store.db.select().from(socialAccounts).orderBy(asc(socialAccounts.handle)).all()
  return store.db.select({ id: workspaces.id, name: workspaces.name }).from(workspaces)
    .orderBy(asc(workspaces.name), asc(workspaces.id)).all()
    .map((workspace) => ({
      ...workspace,
      accounts: accounts.filter(({ workspaceId }) => workspaceId === workspace.id)
        .map(({ id, platform, handle, focus }) => ({ id, platform, handle, focus }))
    }))
}

/** Names stay unique: `ensureWorkspace` and the MCP environment startup find a workspace by name. */
export function renameWorkspace(store: Store, workspaceId: string, name: string): void {
  store.db.transaction((tx) => {
    requireWorkspace(tx, workspaceId)
    if (tx.select({ id: workspaces.id }).from(workspaces).where(and(eq(workspaces.name, name), ne(workspaces.id, workspaceId))).get()) {
      throw new StudioFailure('workspaceNameTaken')
    }
    tx.update(workspaces).set({ name }).where(eq(workspaces.id, workspaceId)).run()
  }, { behavior: 'immediate' })
}

/**
 * Deletes the workspace, every row that belongs to it and its folders. The audit trail stays (DATABASE.md §4).
 * The folders move to tmp/ inside the transaction, so a locked file cancels the whole deletion.
 */
export function deleteWorkspace(store: Store, workspaceId: string): void {
  const trash = join(store.dataDir, 'tmp', `deleted-${uuidv7()}`)
  const moved: [from: string, to: string][] = []
  try {
    store.db.transaction((tx) => {
      requireWorkspace(tx, workspaceId)
      tx.delete(workspaces).where(eq(workspaces.id, workspaceId)).run()
      mkdirSync(trash, { recursive: true })
      for (const folder of WORKSPACE_FOLDERS) {
        const from = join(store.dataDir, folder, workspaceId)
        if (!existsSync(from)) continue
        const to = join(trash, folder)
        renameSync(from, to)
        moved.push([from, to])
      }
    }, { behavior: 'immediate' })
  } catch (error) {
    for (const [from, to] of moved.reverse()) renameSync(to, from)
    throw LOCKED.includes((error as NodeJS.ErrnoException).code ?? '') ? new StudioFailure('workspaceInUse') : error
  }
  try {
    rmSync(trash, { recursive: true, force: true })
  } catch {
    // openStore empties tmp/ at the next start.
  }
}

const scoped = (workspaceId: string, id: string) => and(eq(socialAccounts.id, id), eq(socialAccounts.workspaceId, workspaceId))

export function requireAccount(db: Pick<Database, 'select'>, workspaceId: string, accountId: string): typeof socialAccounts.$inferSelect {
  const account = db.select().from(socialAccounts).where(scoped(workspaceId, accountId)).get()
  if (!account) throw new StudioFailure('accountMissing')
  return account
}

/** Adds an account, or changes the one named by `accountId`. */
export function saveAccount(store: Store, workspaceId: string, accountId: string | null, input: AccountInput): void {
  store.db.transaction((tx) => {
    requireWorkspace(tx, workspaceId)
    if (accountId) requireAccount(tx, workspaceId, accountId)
    const same = tx.select({ id: socialAccounts.id }).from(socialAccounts).where(and(
      eq(socialAccounts.workspaceId, workspaceId), eq(socialAccounts.platform, input.platform), eq(socialAccounts.handle, input.handle))).get()
    if (same && same.id !== accountId) throw new StudioFailure('accountExists')
    if (accountId) tx.update(socialAccounts).set(input).where(scoped(workspaceId, accountId)).run()
    else tx.insert(socialAccounts).values({ workspaceId, ...input }).run()
  }, { behavior: 'immediate' })
}

/** Posts recorded for the account keep their metrics and lose only the account. */
export function removeAccount(store: Store, workspaceId: string, accountId: string): void {
  if (!store.db.delete(socialAccounts).where(scoped(workspaceId, accountId)).returning({ id: socialAccounts.id }).get()) {
    throw new StudioFailure('accountMissing')
  }
}
