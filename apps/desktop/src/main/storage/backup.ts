import { createHash } from 'node:crypto'
import { createReadStream, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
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

/** The path already passed the backup layout check. Only accept ordinary files and directories. */
function backupFile(root: string, rel: string): string {
  const parts = rel.split('/')
  let path = root
  for (const [index, part] of parts.entries()) {
    path = join(path, part)
    const entry = lstatSync(path, { throwIfNoEntry: false })
    if (!(index === parts.length - 1 ? entry?.isFile() : entry?.isDirectory())) {
      throw new Error('Backup file missing or changed: ' + rel)
    }
  }
  return path
}

const backupFiles = z.record(z.string(), z.string().regex(/^[0-9a-f]{64}$/))

async function stageBackup(backupDir: string, staging: string, migrationsFolder: string): Promise<void> {
  const source = realpathSync(backupDir)
  const manifest = JSON.parse(readFileSync(backupFile(source, MANIFEST), 'utf8')) as { format?: unknown; files?: unknown } | null
  if (manifest?.format !== FORMAT) throw new Error('Unsupported backup format')
  const files = backupFiles.parse(manifest.files)
  if (!Object.hasOwn(files, DB_FILE)) throw new Error('Backup has no database')

  // Stage only declared files. Hash the bytes that will be installed and open SQLite without source sidecars.
  for (const [rel, expected] of Object.entries(files)) {
    if (!isBackupFile(rel)) throw new Error('Unexpected file in backup: ' + rel)
    const from = backupFile(source, rel)
    const to = join(staging, rel)
    mkdirSync(dirname(to), { recursive: true })
    await copyFile(from, to)
    if (await sha256File(to) !== expected) throw new Error('Backup file missing or changed: ' + rel)
  }

  const snapshot = new DatabaseSync(join(staging, DB_FILE), { readOnly: true })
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
      const expected = files[assetRelPath(row.workspace_id, row.sha256)]
      if (expected === undefined) throw new Error('Backup is missing an asset file')
      if (expected !== row.sha256) throw new Error('Backup asset hash differs from the database')
    }
  } finally {
    snapshot.close()
  }
}

/** Checks a backup in an isolated directory without touching the live store. */
export async function verifyBackup(backupDir: string, migrationsFolder: string): Promise<void> {
  const staging = mkdtempSync(join(tmpdir(), 'socialith-verify-'))
  try {
    await stageBackup(backupDir, staging, migrationsFolder)
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

/**
 * Replaces the store's data with a verified backup. The store is switched in place.
 * The previous data is kept in `restore-previous-<timestamp>` (only the latest one).
 * If anything fails after the checks, the previous data is put back and the store reopened on it.
 */
export async function restoreBackup(store: Store, backupDir: string): Promise<void> {
  const { client, dataDir, migrationsFolder } = store
  const staging = mkdtempSync(join(dataDir, 'restore-staging-'))
  try {
    await stageBackup(backupDir, staging, migrationsFolder)
    openStore(staging, migrationsFolder).close()
    rmSync(join(staging, 'backups'), { recursive: true, force: true })
    if (client !== store.client || !client.isOpen) throw new Error('Store changed during restore')
    installBackup(store, staging)
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

function installBackup(store: Store, staging: string): void {
  const { dataDir } = store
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
  for (const name of readdirSync(dataDir)) {
    if (name.startsWith('restore-previous-') && join(dataDir, name) !== previous) {
      rmSync(join(dataDir, name), { recursive: true, force: true })
    }
  }
}
