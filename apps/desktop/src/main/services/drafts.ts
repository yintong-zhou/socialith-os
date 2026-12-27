import { and, asc, desc, eq, inArray, isNotNull, isNull, max, ne, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { assetIdsInput as assetIds, captionInput as caption, studioDraftFields, type StudioDraft } from '../../shared/studio'
import { VOICE_MIME } from '../storage/assets'
import { assets, contents, contentVersionAssets, contentVersions, workspaces } from '../storage/schema'
import type { Database, Store } from '../storage/store'

const id = z.uuid()
const dateTime = z.iso.datetime()

export const draftIdInput = z.strictObject({ draftId: id })
export const createDraftInput = z.strictObject({ caption, assetIds: assetIds.optional() })
/** An agent must name the version it read, so an old read cannot replace newer text of the operator (YIN-77). */
export const updateDraftInput = draftIdInput.extend({ expectedVersionId: id, caption: caption.optional(), assetIds: assetIds.optional() })
  .refine((input) => input.caption !== undefined || input.assetIds !== undefined, 'Provide a caption or asset IDs')
const createVersionInput = studioDraftFields.partial({ platform: true, script: true, format: true, assetIds: true })
const reviseVersionInput = studioDraftFields.partial().extend({ draftId: id, expectedVersionId: id.optional() })
  .refine((input) => [input.caption, input.assetIds, input.script, input.format, input.platform].some((value) => value !== undefined))

export const workspaceSchema = z.strictObject({ id, name: z.string(), createdAt: dateTime })
export const draftSchema = z.strictObject({
  id,
  workspaceId: id,
  createdAt: dateTime,
  archivedAt: dateTime.nullable(),
  // The MCP wire contract keeps the original version fields.
  version: z.object({ id, number: z.int().positive(), caption, assetIds, createdAt: dateTime })
})

type Workspace = z.infer<typeof workspaceSchema>
type Draft = StudioDraft
type DraftRow = typeof contents.$inferSelect
type VersionRow = typeof contentVersions.$inferSelect

type Reader = Pick<Database, 'select'>
type Writer = Pick<Database, 'select' | 'insert'>
type DraftStore = { db: Pick<Database, 'transaction'> }

export class ServiceError extends Error {
  constructor(public readonly code: 'NOT_FOUND' | 'INVALID_INPUT' | 'CONFLICT' | 'ARCHIVED', message: string) {
    super(message)
    this.name = 'ServiceError'
  }
}

function parseDraftInput<Schema extends z.ZodType>(schema: Schema, input: z.input<Schema>): z.output<Schema> {
  const parsed = schema.safeParse(input)
  if (!parsed.success) throw new ServiceError('INVALID_INPUT', 'Invalid draft input')
  return parsed.data
}

export function requireWorkspace(db: Reader, workspaceId: string): typeof workspaces.$inferSelect {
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

export function ensureWorkspace(store: Store, name: string): Workspace {
  return store.db.transaction((tx) => {
    const matches = tx.select().from(workspaces).where(eq(workspaces.name, name)).limit(2).all()
    if (matches.length > 1) throw new ServiceError('INVALID_INPUT', 'Workspace name is ambiguous')
    const row = matches[0] ?? tx.insert(workspaces).values({ name }).returning().get()
    return toWorkspace(row)
  }, { behavior: 'immediate' })
}

function toVersion(row: VersionRow, assetIds: string[]): Draft['version'] {
  const { id, number, platform, caption, script, format, createdAt } = row
  return { id, number, platform, caption, script, format, assetIds, createdAt: toIsoDate(createdAt) }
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

function readDrafts(db: Reader, workspaceId: string, filter: SQL | undefined, latestOnly = true): Draft[] {
  const latestNumber = db.select({ number: max(contentVersions.number) }).from(contentVersions)
    .where(and(eq(contentVersions.workspaceId, workspaceId), eq(contentVersions.contentId, contents.id)))
  const rows = db.select({
    content: contents, version: contentVersions, assetId: assets.id,
    backgroundProvenance: contentVersionAssets.backgroundProvenance
  })
    .from(contents)
    .innerJoin(contentVersions, and(
      eq(contentVersions.contentId, contents.id),
      eq(contentVersions.workspaceId, contents.workspaceId),
      latestOnly ? eq(contentVersions.number, latestNumber) : undefined
    ))
    .leftJoin(contentVersionAssets, and(
      eq(contentVersionAssets.versionId, contentVersions.id),
      eq(contentVersionAssets.workspaceId, contentVersions.workspaceId)
    ))
    .leftJoin(assets, and(eq(assets.id, contentVersionAssets.assetId), eq(assets.workspaceId, contents.workspaceId)))
    .where(and(eq(contents.workspaceId, workspaceId), filter))
    .orderBy(desc(contents.createdAt), desc(contents.id), desc(contentVersions.number), asc(contentVersionAssets.position))
    .all()

  const drafts = new Map<string, Draft>()
  for (const { content, version, assetId, backgroundProvenance } of rows) {
    let draft = drafts.get(version.id)
    if (!draft) {
      draft = toDraft(content, toVersion(version, []))
      drafts.set(version.id, draft)
    }
    if (assetId !== null) {
      draft.version.assetIds.push(assetId)
      if (backgroundProvenance) (draft.version.mediaProvenance ??= {})[assetId] = backgroundProvenance
    }
  }
  return [...drafts.values()]
}

export function readDraft(db: Reader, workspaceId: string, draftId: string): Draft {
  const [draft] = readDrafts(db, workspaceId, eq(contents.id, draftId))
  if (!draft) throw new ServiceError('NOT_FOUND', 'Draft not found')
  return draft
}

function insertVersion(db: Writer, values: typeof contentVersions.$inferInsert, assetIds: string[]): Draft['version'] {
  const { workspaceId } = values
  const found = assetIds.length === 0 ? [] : db.select({ id: assets.id, provenance: assets.backgroundProvenance })
    .from(assets).where(and(eq(assets.workspaceId, workspaceId), inArray(assets.id, assetIds), ne(assets.mime, VOICE_MIME))).all()
  if (found.length !== assetIds.length) throw new ServiceError('INVALID_INPUT', 'Asset not found in workspace')
  const version = db.insert(contentVersions).values(values).returning().get()
  const result = toVersion(version, assetIds)
  if (assetIds.length > 0) {
    const sources = new Map(found.map(({ id, provenance }) => [id, provenance]))
    db.insert(contentVersionAssets).values(assetIds.map((assetId, position) => {
      const backgroundProvenance = sources.get(assetId) ?? null
      if (backgroundProvenance) (result.mediaProvenance ??= {})[assetId] = backgroundProvenance
      return { versionId: version.id, assetId, workspaceId, position, backgroundProvenance }
    })).run()
  }
  return result
}

export function createDraft(store: DraftStore, workspaceId: string, input: z.input<typeof createVersionInput>): Draft {
  const { platform = 'instagram', caption, script = '', format = null, assetIds = [] } = parseDraftInput(createVersionInput, input)
  return store.db.transaction((tx) => {
    requireWorkspace(tx, workspaceId)
    const content = tx.insert(contents).values({ workspaceId }).returning().get()
    const version = insertVersion(tx, { workspaceId, contentId: content.id, number: 1, platform, caption, script, format }, assetIds)
    return toDraft(content, version)
  }, { behavior: 'immediate' })
}

export function reviseDraft(store: DraftStore, workspaceId: string, input: z.input<typeof reviseVersionInput>): Draft {
  const { draftId, expectedVersionId, platform, caption, script, format, assetIds } = parseDraftInput(reviseVersionInput, input)
  return store.db.transaction((tx) => {
    const draft = readDraft(tx, workspaceId, draftId)
    if (draft.archivedAt !== null) throw new ServiceError('ARCHIVED', 'Draft is archived')
    if (expectedVersionId && draft.version.id !== expectedVersionId) {
      throw new ServiceError('CONFLICT', 'Draft has a newer version. Read it again before updating.')
    }
    const version = insertVersion(tx, {
      workspaceId,
      contentId: draftId,
      number: draft.version.number + 1,
      platform: platform ?? draft.version.platform,
      caption: caption ?? draft.version.caption,
      script: script ?? draft.version.script,
      format: format === undefined ? draft.version.format : format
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

/** The drafts archived last come first. */
export function listArchivedDrafts(store: Store, workspaceId: string): Draft[] {
  return readDrafts(store.db, workspaceId, isNotNull(contents.archivedAt))
    .sort((a, b) => b.archivedAt!.localeCompare(a.archivedAt!))
}

/** Current captions by draft id, archived drafts too. Ids that are not drafts of the workspace are left out. */
export function draftCaptions(store: Store, workspaceId: string, draftIds: string[]): Map<string, string> {
  return new Map(readDrafts(store.db, workspaceId, inArray(contents.id, draftIds)).map(({ id, version }) => [id, version.caption]))
}

export function listDraftVersions(store: Store, workspaceId: string, draftId: string): Draft['version'][] {
  const versions = readDrafts(store.db, workspaceId, eq(contents.id, draftId), false)
  if (versions.length === 0) throw new ServiceError('NOT_FOUND', 'Draft not found')
  return versions.map(({ version }) => version)
}

export function getDraftVersion(store: Store, workspaceId: string, draftId: string, versionId: string): Draft {
  const [draft] = readDrafts(store.db, workspaceId, and(eq(contents.id, draftId), eq(contentVersions.id, versionId)), false)
  if (!draft) throw new ServiceError('NOT_FOUND', 'Draft version not found')
  return draft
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

/**
 * Undoes `archiveDraft`, for the operator only: no MCP tool calls it. An archived draft cannot change, so its versions, reviews and
 * approval come back as they were. Using an approval still checks its fingerprint.
 */
export function restoreDraft(store: DraftStore, workspaceId: string, draftId: string): Draft {
  parseDraftInput(draftIdInput, { draftId })
  return store.db.transaction((tx) => {
    const draft = readDraft(tx, workspaceId, draftId)
    if (draft.archivedAt === null) return draft
    tx.update(contents).set({ archivedAt: null })
      .where(and(eq(contents.workspaceId, workspaceId), eq(contents.id, draftId))).run()
    return { ...draft, archivedAt: null }
  }, { behavior: 'immediate' })
}
