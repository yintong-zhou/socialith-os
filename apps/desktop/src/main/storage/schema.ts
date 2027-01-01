import { randomBytes } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { check, foreignKey, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { RUN_KINDS, STORED_OUTCOMES, type RunStepTime } from '../../shared/activity'
import type { ProviderId } from '../../shared/ai-provider'
import { IDEA_STATUSES } from '../../shared/research'
import type { BrandCompetitor, BrandLookups, SimilarName } from '../../shared/brand'
import type { Competitor } from '../../shared/competitors'
import { METRIC_QUALITIES, METRIC_SOURCES, METRICS, MISSING_REASONS, SNAPSHOT_WINDOWS } from '../../shared/publications'
import { NICHE_DECISIONS, type NicheAssessment, type NicheFormat } from '../../shared/niche'
import { CONTENT_FORMATS, PLATFORMS } from '../../shared/studio'
import type { AiImage } from '../../shared/image-generation'
import type { BackgroundProvenance } from '../../shared/studio-render'
import type { ReelVoiceSource, VoiceRecording } from '../../shared/voice'

/** RFC 9562 UUIDv7: 48-bit Unix milliseconds, then random bits. Text ids sort by creation time (ARCHITECTURE §5). */
export function uuidv7(now = Date.now()): string {
  const bytes = randomBytes(16)
  bytes.writeUIntBE(now, 0, 6)
  bytes[6] = (bytes[6]! & 0x0f) | 0x70
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

// Timestamps are UTC milliseconds since the epoch.
const createdAt = () => integer('created_at').notNull().$defaultFn(() => Date.now())

export const workspaces = sqliteTable('workspaces', {
  id: text('id').primaryKey().$defaultFn(() => uuidv7()),
  name: text('name').notNull(),
  createdAt: createdAt()
})

/**
 * A social account the operator runs in this workspace. No credentials and no connection state: that is YIN-62.
 * `platform` has no CHECK, like content_versions: SQLite would have to rebuild the table to allow the next one.
 */
export const socialAccounts = sqliteTable('social_accounts', {
  id: text('id').primaryKey().$defaultFn(() => uuidv7()),
  workspaceId: text('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  platform: text('platform', { enum: PLATFORMS }).notNull(),
  handle: text('handle').notNull(),
  focus: text('focus').notNull(),
  createdAt: createdAt()
}, (table) => [
  uniqueIndex('social_accounts_identity').on(table.workspaceId, table.platform, table.handle),
  // Target of the composite foreign key in publication_accounts.
  uniqueIndex('social_accounts_id_workspace').on(table.id, table.workspaceId)
])

export const competitorComparisons = sqliteTable('competitor_comparisons', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  niche: text('niche').notNull(),
  competitors: text('competitors', { mode: 'json' }).$type<Competitor[]>().notNull(),
  createdAt: createdAt()
}, (table) => [index('competitor_comparisons_workspace_date').on(table.workspaceId, table.createdAt)])

// One brief per workspace (YIN-51). The assessment is an AI hypothesis; decision and decided_at are operator-only.
export const nicheBriefs = sqliteTable('niche_briefs', {
  workspaceId: text('workspace_id').primaryKey().references(() => workspaces.id, { onDelete: 'cascade' }),
  // The service keeps the comparison in the same workspace.
  comparisonId: text('comparison_id').references(() => competitorComparisons.id, { onDelete: 'set null' }),
  niche: text('niche').notNull(),
  audience: text('audience').notNull(),
  positioning: text('positioning').notNull(),
  voice: text('voice').notNull(),
  pillars: text('pillars', { mode: 'json' }).$type<string[]>().notNull(),
  formats: text('formats', { mode: 'json' }).$type<NicheFormat[]>().notNull(),
  assessment: text('assessment', { mode: 'json' }).$type<NicheAssessment>(),
  decision: text('decision', { enum: NICHE_DECISIONS }).notNull(),
  decisionNote: text('decision_note').notNull(),
  decidedAt: integer('decided_at'),
  updatedAt: integer('updated_at').notNull()
}, (table) => [check('niche_briefs_decision', sql`(${table.decision} = 'undecided' and ${table.decidedAt} is null) or
  (${table.decision} in ('go', 'no_go') and ${table.decidedAt} is not null)`)])

export const researchIdeas = sqliteTable('research_ideas', {
  id: text('id').primaryKey().$defaultFn(() => uuidv7()),
  workspaceId: text('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  titleKey: text('title_key').notNull(),
  sourceUrl: text('source_url').notNull(),
  sourceKey: text('source_key').notNull(),
  niche: text('niche').notNull(),
  evidence: text('evidence').notNull(),
  status: text('status', { enum: IDEA_STATUSES }).notNull(),
  /** The type of post that suits the idea (YIN-87). Null while nobody chose one, as for every older idea. */
  postType: text('post_type', { enum: CONTENT_FORMATS }),
  createdAt: createdAt()
}, (table) => [
  uniqueIndex('research_ideas_identity').on(table.workspaceId, table.titleKey, table.sourceKey),
  uniqueIndex('research_ideas_id_workspace').on(table.id, table.workspaceId),
  check('research_ideas_status', sql`${table.status} in ('saved', 'shortlisted', 'archived')`)
])

/** Reels of other accounts that the operator read on Instagram (YIN-86). An empty figure is missing, never zero. The multiple is calculated when read. */
export const collectedReels = sqliteTable('collected_reels', {
  id: text('id').primaryKey().$defaultFn(() => uuidv7()),
  workspaceId: text('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  account: text('account').notNull(),
  usualViews: integer('usual_views'),
  views: integer('views').notNull(),
  hook: text('hook').notNull(),
  followers: integer('followers'),
  permalink: text('permalink'),
  publishedOn: text('published_on'),
  enteredAt: integer('entered_at').notNull()
}, (table) => [
  index('collected_reels_workspace').on(table.workspaceId),
  check('collected_reels_usual_views', sql`${table.usualViews} is null or ${table.usualViews} > 0`),
  check('collected_reels_counts', sql`${table.views} >= 0 and (${table.followers} is null or ${table.followers} >= 0)`)
])

export const assets = sqliteTable(
  'assets',
  {
    id: text('id').primaryKey().$defaultFn(() => uuidv7()),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    sha256: text('sha256').notNull(),
    size: integer('size').notNull(),
    mime: text('mime').notNull(),
    originalName: text('original_name'),
    origin: text('origin', { enum: ['imported', 'generated'] }).notNull(),
    backgroundProvenance: text('background_provenance', { mode: 'json' }).$type<BackgroundProvenance>(),
    /** Synthetic voice (YIN-81): the recording on an audio asset, its source on a Reel that uses it. */
    voice: text('voice', { mode: 'json' }).$type<VoiceRecording | ReelVoiceSource>(),
    /** Only on an image made with AI (YIN-76), not on the slides that use it: those name it in `backgroundProvenance`. */
    aiImage: text('ai_image', { mode: 'json' }).$type<AiImage>(),
    createdAt: createdAt()
  },
  (table) => [
    // The same content is stored once per workspace, never shared across workspaces.
    uniqueIndex('assets_workspace_sha256').on(table.workspaceId, table.sha256),
    // Target of the composite foreign key in content_version_assets.
    uniqueIndex('assets_id_workspace').on(table.id, table.workspaceId),
    check('assets_origin', sql`${table.origin} in ('imported', 'generated')`)
  ]
)

export type Asset = typeof assets.$inferSelect

// Content and its versions. Composite foreign keys that include workspace_id let the database itself
// refuse a version, or an asset link, that crosses workspaces (SECURITY T12).

export const contents = sqliteTable(
  'contents',
  {
    id: text('id').primaryKey().$defaultFn(() => uuidv7()),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    archivedAt: integer('archived_at')
  },
  (table) => [uniqueIndex('contents_id_workspace').on(table.id, table.workspaceId)]
)

export const draftResearchIdeas = sqliteTable('draft_research_ideas', {
  draftId: text('draft_id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  ideaId: text('idea_id').notNull()
}, (table) => [
  foreignKey({ columns: [table.draftId, table.workspaceId], foreignColumns: [contents.id, contents.workspaceId] }).onDelete('cascade'),
  foreignKey({ columns: [table.ideaId, table.workspaceId], foreignColumns: [researchIdeas.id, researchIdeas.workspaceId] }).onDelete('cascade')
])

/**
 * The weekly plan (YIN-72): a time to fill, with its pillar and recurring format copied as text from the niche brief.
 * No delete action on the idea and the draft: a slot keeps them. Deleting a workspace still works, as for version assets.
 */
export const planSlots = sqliteTable('plan_slots', {
  id: text('id').primaryKey().$defaultFn(() => uuidv7()),
  workspaceId: text('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  plannedAt: integer('planned_at').notNull(),
  timeZone: text('time_zone').notNull(),
  pillar: text('pillar').notNull(),
  recurringFormat: text('recurring_format').notNull(),
  postType: text('post_type', { enum: CONTENT_FORMATS }).notNull(),
  angle: text('angle').notNull(),
  ideaId: text('idea_id'),
  draftId: text('draft_id'),
  createdAt: createdAt()
}, (table) => [
  foreignKey({ columns: [table.ideaId, table.workspaceId], foreignColumns: [researchIdeas.id, researchIdeas.workspaceId] }),
  foreignKey({ columns: [table.draftId, table.workspaceId], foreignColumns: [contents.id, contents.workspaceId] }),
  // One slot per draft. SQLite treats every NULL as different, so free slots do not collide.
  uniqueIndex('plan_slots_draft').on(table.draftId),
  index('plan_slots_workspace_date').on(table.workspaceId, table.plannedAt)
])

/** Immutable: every revision inserts a row. Order by `number`, not by id (UUIDv7 is not monotonic within a millisecond). */
export const contentVersions = sqliteTable(
  'content_versions',
  {
    id: text('id').primaryKey().$defaultFn(() => uuidv7()),
    contentId: text('content_id').notNull(),
    workspaceId: text('workspace_id').notNull(),
    number: integer('number').notNull(),
    caption: text('caption').notNull(),
    script: text('script').notNull().default(''),
    format: text('format', { enum: CONTENT_FORMATS }),
    platform: text('platform', { enum: PLATFORMS }).notNull().default('instagram'),
    createdAt: createdAt()
  },
  (table) => [
    foreignKey({ columns: [table.contentId, table.workspaceId], foreignColumns: [contents.id, contents.workspaceId] }).onDelete('cascade'),
    uniqueIndex('content_versions_content_number').on(table.contentId, table.number),
    uniqueIndex('content_versions_id_workspace').on(table.id, table.workspaceId)
  ]
)

export const contentVersionAssets = sqliteTable(
  'content_version_assets',
  {
    versionId: text('version_id').notNull(),
    backgroundProvenance: text('background_provenance', { mode: 'json' }).$type<BackgroundProvenance>(),
    assetId: text('asset_id').notNull(),
    workspaceId: text('workspace_id').notNull(),
    position: integer('position').notNull()
  },
  (table) => [
    primaryKey({ columns: [table.versionId, table.position] }),
    foreignKey({ columns: [table.versionId, table.workspaceId], foreignColumns: [contentVersions.id, contentVersions.workspaceId] }).onDelete('cascade'),
    // No cascade: an asset used by a version cannot be deleted. NO ACTION is checked at the end of the statement,
    // so deleting a whole workspace still works (its versions go in the same statement).
    foreignKey({ columns: [table.assetId, table.workspaceId], foreignColumns: [assets.id, assets.workspaceId] })
  ]
)

export const contentTemplates = sqliteTable(
  'content_templates',
  {
    id: text('id').primaryKey().$defaultFn(() => uuidv7()),
    workspaceId: text('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    caption: text('caption').notNull(),
    script: text('script').notNull(),
    format: text('format', { enum: CONTENT_FORMATS })
  },
  (table) => [uniqueIndex('content_templates_workspace_name').on(table.workspaceId, table.name)]
)

export const editorialReviews = sqliteTable(
  'editorial_reviews',
  {
    id: text('id').primaryKey().$defaultFn(() => uuidv7()),
    workspaceId: text('workspace_id').notNull(),
    contentId: text('content_id').notNull(),
    versionId: text('version_id').notNull(),
    attempt: integer('attempt').notNull(),
    fingerprint: text('fingerprint').notNull(),
    plannedAt: integer('planned_at'),
    timeZone: text('time_zone'),
    // The target account and the username it had (YIN-82). No foreign key: the history outlives the account, and one would rebuild the
    // table, whose old copy cascades to the publications and their metrics.
    accountId: text('account_id'),
    accountHandle: text('account_handle'),
    decision: text('decision', { enum: ['approved', 'changesRequested'] }),
    decidedAt: integer('decided_at'),
    createdAt: createdAt()
  },
  (table) => [
    foreignKey({ columns: [table.contentId, table.workspaceId], foreignColumns: [contents.id, contents.workspaceId] }).onDelete('cascade'),
    foreignKey({ columns: [table.versionId, table.workspaceId], foreignColumns: [contentVersions.id, contentVersions.workspaceId] })
      .onDelete('cascade'),
    uniqueIndex('editorial_reviews_content_attempt').on(table.contentId, table.attempt),
    // Target of the composite foreign key in publications.
    uniqueIndex('editorial_reviews_id_workspace').on(table.id, table.workspaceId),
    index('editorial_reviews_workspace').on(table.workspaceId),
    check('editorial_reviews_planned', sql`(${table.plannedAt} is null) = (${table.timeZone} is null)`),
    check('editorial_reviews_decision', sql`(${table.decision} is null and ${table.decidedAt} is null) or
      (${table.decision} is not null and ${table.decision} in ('approved', 'changesRequested') and ${table.decidedAt} is not null)`)
  ]
)

/** A post that is live. A manual row exists only with the permalink the operator entered, which is its confirmation (YIN-49). */
export const publications = sqliteTable('publications', {
  id: text('id').primaryKey().$defaultFn(() => uuidv7()),
  workspaceId: text('workspace_id').notNull(),
  // The approved review names the version and the draft.
  reviewId: text('review_id').notNull(),
  mode: text('mode', { enum: ['manual', 'api'] }).notNull(),
  shortcode: text('shortcode').notNull(),
  permalink: text('permalink').notNull(),
  publishedAt: integer('published_at').notNull(),
  timeZone: text('time_zone').notNull(),
  boosted: integer('boosted', { mode: 'boolean' }).notNull(),
  createdAt: createdAt()
}, (table) => [
  foreignKey({ columns: [table.reviewId, table.workspaceId], foreignColumns: [editorialReviews.id, editorialReviews.workspaceId] }).onDelete('cascade'),
  uniqueIndex('publications_workspace_shortcode').on(table.workspaceId, table.shortcode),
  uniqueIndex('publications_id_workspace').on(table.id, table.workspaceId),
  check('publications_mode', sql`${table.mode} in ('manual', 'api')`)
])

/**
 * The account a post went out on. A post without a row has none: it was recorded before accounts existed, or its account was removed.
 * A separate table, because a composite foreign key on `publications` would rebuild it, and dropping the old copy cascades to the metrics.
 */
export const publicationAccounts = sqliteTable('publication_accounts', {
  publicationId: text('publication_id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  accountId: text('account_id').notNull()
}, (table) => [
  foreignKey({ columns: [table.publicationId, table.workspaceId], foreignColumns: [publications.id, publications.workspaceId] }).onDelete('cascade'),
  foreignKey({ columns: [table.accountId, table.workspaceId], foreignColumns: [socialAccounts.id, socialAccounts.workspaceId] }).onDelete('cascade')
])

/** Append-only: a correction adds the next `revision` and the highest one counts. */
export const metricSnapshots = sqliteTable('metric_snapshots', {
  id: text('id').primaryKey().$defaultFn(() => uuidv7()),
  workspaceId: text('workspace_id').notNull(),
  publicationId: text('publication_id').notNull(),
  window: text('window', { enum: SNAPSHOT_WINDOWS }).notNull(),
  revision: integer('revision').notNull(),
  readAt: integer('read_at'),
  source: text('source', { enum: METRIC_SOURCES }).notNull(),
  note: text('note').notNull(),
  createdAt: createdAt()
}, (table) => [
  foreignKey({ columns: [table.publicationId, table.workspaceId], foreignColumns: [publications.id, publications.workspaceId] }).onDelete('cascade'),
  uniqueIndex('metric_snapshots_revision').on(table.publicationId, table.window, table.revision),
  uniqueIndex('metric_snapshots_id_workspace').on(table.id, table.workspaceId),
  check('metric_snapshots_window', sql`${table.window} in ('h24', 'h72', 'd7')`),
  check('metric_snapshots_source', sql`${table.source} in ('manual', 'api', 'synthetic')`)
])

/** One row per metric. The database itself refuses a missing value stored as a number, and a number without a quality. */
export const metricValues = sqliteTable('metric_values', {
  snapshotId: text('snapshot_id').notNull(),
  workspaceId: text('workspace_id').notNull(),
  metric: text('metric', { enum: METRICS }).notNull(),
  value: integer('value'),
  quality: text('quality', { enum: METRIC_QUALITIES }).notNull(),
  reason: text('reason', { enum: MISSING_REASONS })
}, (table) => [
  primaryKey({ columns: [table.snapshotId, table.metric] }),
  foreignKey({ columns: [table.snapshotId, table.workspaceId], foreignColumns: [metricSnapshots.id, metricSnapshots.workspaceId] }).onDelete('cascade'),
  check('metric_values_metric', sql`${table.metric} in ('reach', 'likes', 'comments', 'saves', 'shares', 'follows')`),
  check('metric_values_missing', sql`(${table.quality} in ('actual', 'estimated') and ${table.value} is not null and ${table.value} >= 0 and ${table.reason} is null) or
    (${table.quality} = 'missing' and ${table.value} is null and ${table.reason} is not null and
     ${table.reason} in ('belowMinimum', 'notOffered', 'notShownYet', 'snapshotMissed', 'other'))`)
])

export const agentAuditEvents = sqliteTable(
  'agent_audit_events',
  {
    id: text('id').primaryKey().$defaultFn(() => uuidv7()),
    workspaceId: text('workspace_id').notNull(),
    actorType: text('actor_type', { enum: ['agent', 'human'] }).notNull(),
    actorId: text('actor_id').notNull(),
    operation: text('operation').notNull(),
    targetId: text('target_id'),
    outcome: text('outcome', { enum: ['succeeded', 'denied', 'failed'] }).notNull(),
    createdAt: createdAt()
  },
  (table) => [
    index('agent_audit_workspace_date').on(table.workspaceId, table.createdAt),
    check('agent_audit_actor_type', sql`${table.actorType} in ('agent', 'human')`),
    check('agent_audit_outcome', sql`${table.outcome} in ('succeeded', 'denied', 'failed')`)
  ]
)

/**
 * How long finished work took (YIN-78): no prompt, answer, search query or address. `workspace_id` is null for work of the local
 * profile. `kind` and `provider` have no CHECK, like the platform columns: SQLite would have to rebuild the table to allow the next one.
 */
export const runHistory = sqliteTable('run_history', {
  /** The id the renderer chose for the run. */
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').references(() => workspaces.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: RUN_KINDS }).notNull(),
  provider: text('provider').$type<ProviderId>(),
  model: text('model'),
  outcome: text('outcome', { enum: STORED_OUTCOMES }).notNull(),
  startedAt: integer('started_at').notNull(),
  durationMs: integer('duration_ms').notNull(),
  steps: text('steps', { mode: 'json' }).$type<RunStepTime[]>().notNull(),
  /** Names of the pinned skills the prompt followed (YIN-80). Null when nothing recorded them, empty when all were off. */
  skills: text('skills', { mode: 'json' }).$type<string[]>()
}, (table) => [
  index('run_history_workspace_date').on(table.workspaceId, table.startedAt),
  index('run_history_kind_date').on(table.kind, table.startedAt),
  check('run_history_outcome', sql`${table.outcome} in ('completed', 'cancelled', 'timed_out', 'failed')`),
  check('run_history_duration', sql`${table.durationMs} >= 0`)
])

export const localProfile = sqliteTable('local_profile', {
  id: integer('id').primaryKey(),
  displayName: text('display_name').notNull()
}, (table) => [check('local_profile_singleton', sql`${table.id} = 1`)])

/** Pinned skills the operator turned off (YIN-79), for every workspace. The registry itself is a file (SKILL_SPEC.md). */
export const disabledSkills = sqliteTable('disabled_skills', {
  sourceId: text('source_id').notNull(),
  name: text('name').notNull()
}, (table) => [primaryKey({ columns: [table.sourceId, table.name] })])

/**
 * Brand research of the local profile (YIN-5). No workspace_id on purpose: it holds no workspace data and must work before the
 * first workspace exists. No owner column either, because a database has one profile. Lookups and decision are operator-only.
 */
export const brandChecks = sqliteTable('brand_checks', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  competitors: text('competitors', { mode: 'json' }).$type<BrandCompetitor[]>().notNull(),
  similarNames: text('similar_names', { mode: 'json' }).$type<SimilarName[]>().notNull(),
  lookups: text('lookups', { mode: 'json' }).$type<BrandLookups>().notNull(),
  decision: text('decision', { enum: NICHE_DECISIONS }).notNull(),
  decisionNote: text('decision_note').notNull(),
  decidedAt: integer('decided_at'),
  createdAt: createdAt()
}, (table) => [check('brand_checks_decision', sql`(${table.decision} = 'undecided' and ${table.decidedAt} is null) or
  (${table.decision} in ('go', 'no_go') and ${table.decidedAt} is not null)`)])
