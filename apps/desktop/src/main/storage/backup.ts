import { createHash } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { copyFile, cp } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { assetRelPath } from './assets'
import { assets } from './schema'
import { DB_FILE, openStore, reconnect, snapshotDb, type Store, timestamp, unknownMigrations } from './store'

// Backup folder: socialith.db (snapshot), workspaces/<id>/assets/<sha256>, manifest.json. See docs/DATABASE.md.
const FORMAT = 1
const MANIFEST = 'manifest.json'
const LIVE_ENTRIES = [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`, 'workspaces']

interface Manifest {
  format: number
  createdAt: string
  /** Relative path → SHA-256 of every file in the backup. */
  files: Record<string, string>
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer)
  return hash.digest('hex')
}

/** Writes a backup of the store into `targetDir`, which must not exist or be empty. */
export async function createBackup(store: Store, targetDir: string): Promise<void> {
  if (existsSync(targetDir) && readdirSync(targetDir).length > 0) throw new Error('Backup folder is not empty')
  mkdirSync(targetDir, { recursive: true })

  // Synchronous, so no write can land between the snapshot and the asset list.
  snapshotDb(store.client, join(targetDir, DB_FILE))
  const rows = store.db.select({ workspaceId: assets.workspaceId, sha256: assets.sha256 }).from(assets).all()

  const files: Record<string, string> = { [DB_FILE]: await sha256File(join(targetDir, DB_FILE)) }
  for (const { workspaceId, sha256 } of rows) {
    const rel = assetRelPath(workspaceId, sha256)
    mkdirSync(dirname(join(targetDir, rel)), { recursive: true })
    await copyFile(join(store.dataDir, rel), join(targetDir, rel))
    files[rel] = sha256
  }
  const manifest: Manifest = { format: FORMAT, createdAt: new Date().toISOString(), files }
  writeFileSync(join(targetDir, MANIFEST), JSON.stringify(manifest, null, 2))
}

function isBackupFile(rel: string): boolean {
  if (rel === DB_FILE) return true
  const [, workspaceId = '', , sha256 = ''] = rel.split('/')
  try {
    return rel === assetRelPath(workspaceId, sha256)
  } catch {
    return false
  }
}

/**
 * Checks a backup without touching the store: format, file hashes, SQLite integrity and foreign keys,
 * migrations known to this app, and a file for every asset row. Throws on the first problem.
 */
export async function verifyBackup(backupDir: string, migrationsFolder: string): Promise<void> {
  const manifest = JSON.parse(readFileSync(join(backupDir, MANIFEST), 'utf8')) as Manifest
  if (manifest.format !== FORMAT) throw new Error(`Unsupported backup format: ${manifest.format}`)
  if (!manifest.files?.[DB_FILE]) throw new Error('Backup has no database')

  for (const [rel, expected] of Object.entries(manifest.files)) {
    // Only the known layout, so a crafted manifest cannot point outside the backup folder.
    if (!isBackupFile(rel)) throw new Error(`Unexpected file in backup: ${rel}`)
    const path = join(backupDir, rel)
    if (!existsSync(path) || (await sha256File(path)) !== expected) throw new Error(`Backup file missing or changed: ${rel}`)
  }

  const snapshot = new DatabaseSync(join(backupDir, DB_FILE), { readOnly: true })
  try {
    let integrity: unknown
    try {
      integrity = snapshot.prepare('PRAGMA integrity_check').get()?.['integrity_check']
    } catch {
      integrity = 'unreadable'
    }
    if (integrity !== 'ok') throw new Error('Backup database failed the integrity check')

    if (unknownMigrations(snapshot, migrationsFolder).length > 0) {
      throw new Error('Backup comes from a newer version of SocialithOS')
    }
    if (snapshot.prepare('PRAGMA foreign_key_check').get()) {
      throw new Error('Backup database failed the foreign key check')
    }

    const rows = snapshot.prepare('SELECT workspace_id, sha256 FROM assets').all() as { workspace_id: string; sha256: string }[]
    for (const row of rows) {
      if (!manifest.files[assetRelPath(row.workspace_id, row.sha256)]) throw new Error('Backup is missing an asset file')
    }
  } finally {
    snapshot.close()
  }
}

/**
 * Replaces the store's data with a verified backup. The store is switched in place.
 * The previous data is kept in `restore-previous-<timestamp>` (only the latest one).
 * If anything fails after the checks, the previous data is put back and the store reopened on it.
 */
export async function restoreBackup(store: Store, backupDir: string): Promise<void> {
  await verifyBackup(backupDir, store.migrationsFolder)
  const { dataDir } = store

  // Copy and migrate in a staging folder first, while the live store stays open.
  const staging = join(dataDir, 'restore-staging')
  rmSync(staging, { recursive: true, force: true })
  mkdirSync(staging)
  await copyFile(join(backupDir, DB_FILE), join(staging, DB_FILE))
  if (existsSync(join(backupDir, 'workspaces'))) await cp(join(backupDir, 'workspaces'), join(staging, 'workspaces'), { recursive: true })
  openStore(staging, store.migrationsFolder).close()
  rmSync(join(staging, 'backups'), { recursive: true, force: true })

  // Windows cannot rename an open database file: close, swap, reconnect.
  // Every completed rename is recorded, so a failure undoes exactly those and nothing else.
  const previous = join(dataDir, `restore-previous-${timestamp()}`)
  mkdirSync(previous)
  const moved: [from: string, to: string][] = []
  const move = (fromDir: string, toDir: string) => {
    for (const name of LIVE_ENTRIES) {
      const from = join(fromDir, name)
      if (!existsSync(from)) continue
      renameSync(from, join(toDir, name))
      moved.push([from, join(toDir, name)])
    }
  }
  store.close()
  try {
    move(dataDir, previous)
    move(staging, dataDir)
    reconnect(store)
  } catch (error) {
    for (const [from, to] of moved.reverse()) renameSync(to, from)
    rmSync(previous, { recursive: true, force: true })
    reconnect(store)
    throw new Error('Restore failed; the previous data was kept', { cause: error })
  }
  rmSync(staging, { recursive: true, force: true })
  for (const name of readdirSync(dataDir)) {
    if (name.startsWith('restore-previous-') && join(dataDir, name) !== previous) {
      rmSync(join(dataDir, name), { recursive: true, force: true })
    }
  }
}
