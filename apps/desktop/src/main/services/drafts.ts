import { and, asc, desc, eq, inArray, isNull, max, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { assets, contents, contentVersionAssets, contentVersions, workspaces } from '../storage/schema'
import type { Database, Store } from '../storage/store'

const id = z.uuid()
const caption = z.string().max(2200)
const assetIds = z.array(id).max(20).refine((ids) => new Set(ids).size === ids.length, 'Asset IDs must be unique')
const dateTime = z.iso.datetime()

export const draftIdInput = z.strictObject({ draftId: id })
export const createDraftInput = z.strictObject({ caption, assetIds: assetIds.optional() })
export const updateDraftInput = draftIdInput.extend({ caption: caption.optional(), assetIds: assetIds.optional() })
  .refine((input) => input.caption !== undefined || input.assetIds !== undefined, 'Provide a caption or asset IDs')

export const workspaceSchema = z.strictObject({ id, name: z.string(), createdAt: dateTime })
export const draftSchema = z.strictObject({
  id,
  workspaceId: id,
  createdAt: dateTime,
  archivedAt: dateTime.nullable(),
  version: z.strictObject({ id, number: z.int().positive(), caption, assetIds, createdAt: dateTime })
})

type Workspace = z.infer<typeof workspaceSchema>
type Draft = z.infer<typeof draftSchema>
type DraftRow = typeof contents.$inferSelect
type VersionRow = typeof contentVersions.$inferSelect

type Reader = Pick<Database, 'select'>
type Writer = Pick<Database, 'select' | 'insert'>
type DraftStore = { db: Pick<Database, 'transaction'> }

export class ServiceError extends Error {
  constructor(public readonly code: 'NOT_FOUND' | 'INVALID_INPUT', message: string) {
    super(message)
    this.name = 'ServiceError'
  }
}

function parseDraftInput<Schema extends z.ZodType>(schema: Schema, input: z.input<Schema>): z.output<Schema> {
  const parsed = schema.safeParse(input)
  if (!parsed.success) throw new ServiceError('INVALID_INPUT', 'Invalid draft input')
  return parsed.data
}

function requireWorkspace(db: Reader, workspaceId: string): typeof workspaces.$inferSelect {
  const workspace = db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).get()
  if (!workspace) throw new ServiceError('NOT_FOUND', 'Workspace not found')
  return workspace
}

const toIsoDate = (timestamp: number): string => new Date(timestamp).toISOString()

function toWorkspace({ id, name, createdAt }: typeof workspaces.$inferSelect): Workspace {
  return { id, name, createdAt: toIsoDate(createdAt) }
}

export function getWorkspace(store: Store, workspaceId: string): Workspace {
  return toWorkspace(requireWorkspace(store.db, workspaceId))
}

export function listWorkspaces(store: Store): { id: string; name: string }[] {
  return store.db.select({ id: workspaces.id, name: workspaces.name })
    .from(workspaces).orderBy(asc(workspaces.name), asc(workspaces.id)).all()
}

export function ensureWorkspace(store: Store, name: string): Workspace {
  return store.db.transaction((tx) => {
    const matches = tx.select().from(workspaces).where(eq(workspaces.name, name)).limit(2).all()
    if (matches.length > 1) throw new ServiceError('INVALID_INPUT', 'Workspace name is ambiguous')
    const row = matches[0] ?? tx.insert(workspaces).values({ name }).returning().get()
    return toWorkspace(row)
  }, { behavior: 'immediate' })
}

function toVersion(row: VersionRow, assetIds: string[]): Draft['version'] {
  return { id: row.id, number: row.number, caption: row.caption, assetIds, createdAt: toIsoDate(row.createdAt) }
}

function toDraft(row: DraftRow, version: Draft['version']): Draft {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    createdAt: toIsoDate(row.createdAt),
    archivedAt: row.archivedAt === null ? null : toIsoDate(row.archivedAt),
    version
  }
}

function readDrafts(db: Reader, workspaceId: string, filter: SQL): Draft[] {
  const latestNumber = db.select({ number: max(contentVersions.number) }).from(contentVersions)
    .where(and(eq(contentVersions.workspaceId, workspaceId), eq(contentVersions.contentId, contents.id)))
  const rows = db.select({ content: contents, version: contentVersions, assetId: assets.id })
    .from(contents)
    .innerJoin(contentVersions, and(
      eq(contentVersions.contentId, contents.id),
      eq(contentVersions.workspaceId, contents.workspaceId),
      eq(contentVersions.number, latestNumber)
    ))
    .leftJoin(contentVersionAssets, and(
      eq(contentVersionAssets.versionId, contentVersions.id),
      eq(contentVersionAssets.workspaceId, contentVersions.workspaceId)
    ))
    .leftJoin(assets, and(eq(assets.id, contentVersionAssets.assetId), eq(assets.workspaceId, contents.workspaceId)))
    .where(and(eq(contents.workspaceId, workspaceId), filter))
    .orderBy(desc(contents.createdAt), desc(contents.id), asc(contentVersionAssets.position))
    .all()

  const drafts = new Map<string, Draft>()
  for (const { content, version, assetId } of rows) {
    let draft = drafts.get(content.id)
    if (!draft) {
      draft = toDraft(content, toVersion(version, []))
      drafts.set(draft.id, draft)
    }
    if (assetId !== null) draft.version.assetIds.push(assetId)
  }
  return [...drafts.values()]
}

function readDraft(db: Reader, workspaceId: string, draftId: string): Draft {
  const [draft] = readDrafts(db, workspaceId, eq(contents.id, draftId))
  if (!draft) throw new ServiceError('NOT_FOUND', 'Draft not found')
  return draft
}

function insertVersion(db: Writer, values: typeof contentVersions.$inferInsert, assetIds: string[]): Draft['version'] {
  const { workspaceId } = values
  if (assetIds.length > 0) {
    const found = db.select({ id: assets.id }).from(assets)
      .where(and(eq(assets.workspaceId, workspaceId), inArray(assets.id, assetIds))).all()
    if (found.length !== assetIds.length) throw new ServiceError('INVALID_INPUT', 'Asset not found in workspace')
  }

  const version = db.insert(contentVersions).values(values).returning().get()
  if (assetIds.length > 0) {
    db.insert(contentVersionAssets).values(assetIds.map((assetId, position) => ({
      versionId: version.id, assetId, workspaceId, position
    }))).run()
  }
  return toVersion(version, assetIds)
}

export function createDraft(store: DraftStore, workspaceId: string, input: z.input<typeof createDraftInput>): Draft {
  const { caption, assetIds = [] } = parseDraftInput(createDraftInput, input)
  return store.db.transaction((tx) => {
    requireWorkspace(tx, workspaceId)
    const content = tx.insert(contents).values({ workspaceId }).returning().get()
    const version = insertVersion(tx, { workspaceId, contentId: content.id, number: 1, caption }, assetIds)
    return toDraft(content, version)
  }, { behavior: 'immediate' })
}

export function reviseDraft(store: DraftStore, workspaceId: string, input: z.input<typeof updateDraftInput>): Draft {
  const { draftId, caption, assetIds } = parseDraftInput(updateDraftInput, input)
  return store.db.transaction((tx) => {
    const draft = readDraft(tx, workspaceId, draftId)
    if (draft.archivedAt !== null) throw new ServiceError('INVALID_INPUT', 'Draft is archived')
    const version = insertVersion(tx, {
      workspaceId,
      contentId: draftId,
      number: draft.version.number + 1,
      caption: caption ?? draft.version.caption
    }, assetIds ?? draft.version.assetIds)
    return { ...draft, version }
  }, { behavior: 'immediate' })
}

export function getDraft(store: Store, workspaceId: string, draftId: string): Draft {
  parseDraftInput(draftIdInput, { draftId })
  return readDraft(store.db, workspaceId, draftId)
}

export function listDrafts(store: Store, workspaceId: string): Draft[] {
  return readDrafts(store.db, workspaceId, isNull(contents.archivedAt))
}

export function archiveDraft(store: DraftStore, workspaceId: string, draftId: string): Draft {
  parseDraftInput(draftIdInput, { draftId })
  return store.db.transaction((tx) => {
    const draft = readDraft(tx, workspaceId, draftId)
    if (draft.archivedAt !== null) return draft
    const archivedAt = Date.now()
    tx.update(contents).set({ archivedAt })
      .where(and(eq(contents.workspaceId, workspaceId), eq(contents.id, draftId))).run()
    return { ...draft, archivedAt: toIsoDate(archivedAt) }
  }, { behavior: 'immediate' })
}
