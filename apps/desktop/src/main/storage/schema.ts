import { randomBytes } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { check, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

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
    createdAt: createdAt()
  },
  (table) => [
    // The same content is stored once per workspace, never shared across workspaces.
    uniqueIndex('assets_workspace_sha256').on(table.workspaceId, table.sha256),
    check('assets_origin', sql`${table.origin} in ('imported', 'generated')`)
  ]
)

export type Asset = typeof assets.$inferSelect
