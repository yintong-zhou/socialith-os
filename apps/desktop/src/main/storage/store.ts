import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { migrate } from 'drizzle-orm/node-sqlite/migrator'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { getMigrationsToRun } from 'drizzle-orm/migrator.utils'

// No Electron imports here: paths come from the caller, so this folder can move to packages/db unchanged.

export const DB_FILE = 'socialith.db'
export const MIGRATIONS_TABLE = '__drizzle_migrations'
const PRE_MIGRATION_BACKUPS_KEPT = 3

export type Database = ReturnType<typeof connect>['db']

/**
 * The open workspace store. `restoreBackup` swaps `client` and `db` in place,
 * so read them from the store at each use instead of keeping a copy.
 */
export interface Store {
  readonly dataDir: string
  readonly migrationsFolder: string
  client: DatabaseSync
  db: Database
  close(): void
}

function connect(file: string) {
  const client = new DatabaseSync(file)
  client.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  return { client, db: drizzle({ client }) }
}

/** Opens `<dataDir>/socialith.db` and applies pending migrations, after a snapshot if the database already exists. */
export function openStore(dataDir: string, migrationsFolder: string): Store {
  mkdirSync(dataDir, { recursive: true })
  rmSync(join(dataDir, 'tmp'), { recursive: true, force: true }) // leftovers of an interrupted asset import
  const store: Store = {
    dataDir,
    migrationsFolder,
    ...connectAndMigrate(dataDir, migrationsFolder),
    close: () => store.client.close()
  }
  return store
}

/** Reconnects a closed store to the database file in its data folder. Used by restore. */
export function reconnect(store: Store): void {
  Object.assign(store, connectAndMigrate(store.dataDir, store.migrationsFolder))
}

function connectAndMigrate(dataDir: string, migrationsFolder: string) {
  const file = join(dataDir, DB_FILE)
  const existed = existsSync(file)
  const { client, db } = connect(file)
  try {
    if (unknownMigrations(client, migrationsFolder).length > 0) {
      throw new Error('This data was written by a newer version of SocialithOS')
    }
    if (existed && pendingMigrations(client, migrationsFolder) > 0) backupBeforeMigrating(client, dataDir)
    migrate(db, { migrationsFolder, migrationsTable: MIGRATIONS_TABLE })
  } catch (error) {
    client.close()
    throw error
  }
  return { client, db }
}

interface AppliedMigration {
  id: number
  hash: string
  created_at: string
  name: string | null
}

/** Migrations recorded in a database, or [] if it has no migrations table. */
function appliedMigrations(client: DatabaseSync): AppliedMigration[] {
  const table = client.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(MIGRATIONS_TABLE)
  if (!table) return []
  return client.prepare(`SELECT id, hash, created_at, name FROM "${MIGRATIONS_TABLE}"`).all() as unknown as AppliedMigration[]
}

/**
 * Migrations recorded in the database that this app does not have, i.e. data from a newer version.
 * Matched by name, like Drizzle's migrator: the file hash changes with line endings.
 */
export function unknownMigrations(client: DatabaseSync, migrationsFolder: string): AppliedMigration[] {
  const known = new Set(readMigrationFiles({ migrationsFolder }).map((m) => m.name))
  return appliedMigrations(client).filter((m) => !m.name || !known.has(m.name))
}

function pendingMigrations(client: DatabaseSync, migrationsFolder: string): number {
  return getMigrationsToRun({
    localMigrations: readMigrationFiles({ migrationsFolder }),
    dbMigrations: appliedMigrations(client)
  }).length
}

/** Consistent copy of the live database, WAL included. */
export function snapshotDb(client: DatabaseSync, target: string): void {
  client.prepare('VACUUM INTO ?').run(target)
}

export const timestamp = (): string => new Date().toISOString().replace(/[:.]/g, '-')

// Database only: migrations never touch the asset files, which can be large.
function backupBeforeMigrating(client: DatabaseSync, dataDir: string): void {
  const dir = join(dataDir, 'backups')
  mkdirSync(dir, { recursive: true })
  snapshotDb(client, join(dir, `pre-migration-${timestamp()}.db`))
  const old = readdirSync(dir)
    .filter((name) => name.startsWith('pre-migration-'))
    .sort()
    .slice(0, -PRE_MIGRATION_BACKUPS_KEPT)
  for (const name of old) rmSync(join(dir, name))
}
