import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { assetPath, assetRelPath, importAsset, importAssets, listAssets } from './assets'
import { createBackup, restoreBackup } from './backup'
import { assets, uuidv7, workspaces } from './schema'
import { DB_FILE, MIGRATIONS_TABLE, openStore, reconnect, type Store } from './store'

// renameSync passes through, unless a test sets failRename to simulate a locked file on Windows.
const fsControl = vi.hoisted(() => ({ failRename: null as ((from: string) => boolean) | null }))
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    renameSync: (from: string, to: string) => {
      if (fsControl.failRename?.(String(from))) throw new Error('Simulated rename failure')
      actual.renameSync(from, to)
    }
  }
})

const migrations = join(import.meta.dirname, '../../../drizzle')
const migrationNames = readdirSync(migrations, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()
const dirs: string[] = []
const stores: Store[] = []

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'socialith-storage-'))
  dirs.push(dir)
  return dir
}

function open(dataDir: string, migrationsFolder = migrations): Store {
  const store = openStore(dataDir, migrationsFolder)
  stores.push(store)
  return store
}

// Windows keeps open SQLite files locked: close every store before removing its folder.
afterEach(() => {
  for (const store of stores.splice(0)) {
    if (store.client.isOpen) store.close()
  }
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const image = { mime: 'image/jpeg', origin: 'imported', originalName: 'photo.jpg' } as const

function syntheticFile(content = 'synthetic image bytes'): string {
  const file = join(tempDir(), 'photo.jpg')
  writeFileSync(file, content)
  return file
}

const addWorkspace = (store: Store, name: string) => store.db.insert(workspaces).values({ name }).returning().get()

const state = (store: Store) => ({
  workspaces: store.db.select().from(workspaces).all(),
  assets: store.db.select().from(assets).all()
})

const count = (client: DatabaseSync, sql: string) => (client.prepare(sql).get() as { n: number }).n

it('rolls back a generated asset batch if one file cannot be installed', async () => {
  const store = open(tempDir())
  const workspace = addWorkspace(store, 'Render workspace')
  const first = syntheticFile('First slide')
  const second = syntheticFile('Second slide')
  const sources = [first, second].map((sourcePath) => ({ sourcePath, input: image }))
  let renames = 0
  fsControl.failRename = () => ++renames === 2
  try {
    await expect(importAssets(store, workspace.id, sources)).rejects.toThrow('Simulated rename failure')
  } finally {
    fsControl.failRename = null
  }
  expect(listAssets(store, workspace.id)).toEqual([])
  expect(existsSync(assetPath(store, workspace.id, sha256(first)))).toBe(false)
  expect(readdirSync(join(store.dataDir, 'tmp'))).toEqual([])

  const installed = await importAssets(store, workspace.id, sources)
  expect(installed.map(({ sha256: hash }) => hash)).toEqual([sha256(first), sha256(second)])
  expect(await importAssets(store, workspace.id, sources)).toEqual(installed)
})

it('discards staged assets when the workspace store reconnects during validation', async () => {
  const store = open(tempDir())
  const workspace = addWorkspace(store, 'Render workspace')
  const file = syntheticFile()
  await expect(importAsset(store, workspace.id, file, async () => {
    store.close()
    reconnect(store)
    return image
  })).rejects.toThrow('Asset store changed during import')
  expect(listAssets(store, workspace.id)).toEqual([])
  expect(existsSync(assetPath(store, workspace.id, sha256(file)))).toBe(false)
  expect(readdirSync(join(store.dataDir, 'tmp'))).toEqual([])
  await expect(importAsset(store, workspace.id, file, image)).resolves.toMatchObject({ sha256: sha256(file) })
})

const appliedMigrationNames = (store: Store) =>
  store.client.prepare(`SELECT name FROM "${MIGRATIONS_TABLE}" ORDER BY name`).all().map((row) => row['name'])

/** A store with one workspace and one asset, and a backup of it. */
async function backedUp() {
  const dataDir = tempDir()
  const store = open(dataDir)
  const workspace = addWorkspace(store, 'Northwind Studio')
  const asset = await importAsset(store, workspace.id, syntheticFile(), image)
  const backupDir = join(tempDir(), 'backup')
  await createBackup(store, backupDir)
  return { dataDir, store, workspace, asset, backupDir }
}

const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')

function editManifest(backupDir: string, edit: (files: Record<string, string>) => void): void {
  const path = join(backupDir, 'manifest.json')
  const manifest = JSON.parse(readFileSync(path, 'utf8'))
  edit(manifest.files)
  writeFileSync(path, JSON.stringify(manifest))
}

// Rewrites the snapshot hash, so the hash check passes and only the check under test can fail.
const rehashDb = (backupDir: string) => editManifest(backupDir, (files) => (files[DB_FILE] = sha256(join(backupDir, DB_FILE))))

describe('storage', () => {
  it('adds draft tables to an existing store while preserving its workspace and asset', () => {
    const dataDir = tempDir()
    const initialMigrations = tempDir()
    cpSync(join(migrations, '20261218121957_init'), join(initialMigrations, '20261218121957_init'), { recursive: true })
    const original = open(dataDir, initialMigrations)
    const workspace = addWorkspace(original, 'Before drafts')
    const file = syntheticFile()
    const asset = {
      ...image, id: uuidv7(), workspaceId: workspace.id, sha256: sha256(file),
      size: readFileSync(file).length, createdAt: Date.now()
    }
    original.client.prepare(`
      INSERT INTO assets (id, workspace_id, sha256, size, mime, original_name, origin, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(asset.id, asset.workspaceId, asset.sha256, asset.size, asset.mime, asset.originalName, asset.origin, asset.createdAt)
    const path = assetPath(original, asset.workspaceId, asset.sha256)
    mkdirSync(join(path, '..'), { recursive: true })
    cpSync(file, path)
    original.close()

    const upgraded = open(dataDir)
    expect(appliedMigrationNames(upgraded)).toEqual(migrationNames)
    expect(state(upgraded)).toEqual({ workspaces: [workspace], assets: [{ ...asset, backgroundProvenance: null, voice: null, aiImage: null }] })
    expect(readFileSync(path)).toEqual(readFileSync(file))
    expect(count(upgraded.client, 'SELECT count(*) n FROM contents')).toBe(0)
    expect(readdirSync(join(dataDir, 'backups'))).toHaveLength(1)
  })

  it('keeps workspaces and assets across a restart without re-running migrations', async () => {
    const dataDir = tempDir()
    let store = open(dataDir)
    const workspace = addWorkspace(store, 'Northwind Studio')
    const asset = await importAsset(store, workspace.id, syntheticFile(), image)
    store.close()

    store = open(dataDir)
    expect(listAssets(store, workspace.id)).toEqual([asset])
    expect(readFileSync(assetPath(store, workspace.id, asset.sha256), 'utf8')).toBe('synthetic image bytes')
    expect(appliedMigrationNames(store)).toEqual(migrationNames)
    expect(existsSync(join(dataDir, 'backups'))).toBe(false)
  })

  it('scopes assets to their workspace and stores identical content once per workspace', async () => {
    const dataDir = tempDir()
    const store = open(dataDir)
    const a = addWorkspace(store, 'A')
    const b = addWorkspace(store, 'B')
    const file = syntheticFile()

    const first = await importAsset(store, a.id, file, image)
    expect(await importAsset(store, a.id, file, image)).toEqual(first)
    const inB = await importAsset(store, b.id, file, image)

    expect(listAssets(store, a.id)).toEqual([first])
    expect(listAssets(store, b.id)).toEqual([inB])
    expect(inB.id).not.toBe(first.id)
    expect(existsSync(assetPath(store, a.id, first.sha256))).toBe(true)
    expect(existsSync(assetPath(store, b.id, inB.sha256))).toBe(true)
    expect(readdirSync(join(dataDir, 'tmp'))).toEqual([])
  })

  it('refuses assets for an unknown or malformed workspace id without writing files', async () => {
    const dataDir = tempDir()
    const store = open(dataDir)
    await expect(importAsset(store, uuidv7(), syntheticFile(), image)).rejects.toThrow()
    await expect(importAsset(store, '../../outside', syntheticFile(), image)).rejects.toThrow('Invalid asset reference')
    expect(existsSync(join(dataDir, 'workspaces'))).toBe(false)
    expect(readdirSync(join(dataDir, 'tmp'))).toEqual([])
  })

  it('restores a backup over changed data', async () => {
    const { dataDir, store, workspace, asset, backupDir } = await backedUp()
    const before = state(store)
    const notes = join('workspaces', workspace.id, 'assets', 'notes.txt')
    writeFileSync(join(backupDir, notes), 'Backup operator notes')

    addWorkspace(store, 'Created after the backup')
    store.db.delete(assets).run()
    await restoreBackup(store, backupDir)

    expect(state(store)).toEqual(before)
    expect(readFileSync(assetPath(store, workspace.id, asset.sha256), 'utf8')).toBe('synthetic image bytes')
    expect(existsSync(join(dataDir, notes))).toBe(false)
    expect(readdirSync(dataDir).filter((name) => name.startsWith('restore-previous-'))).toHaveLength(1)

    // The restored store keeps working.
    addWorkspace(store, 'After restore')
    expect(state(store).workspaces).toHaveLength(2)
  })

  const corruptions: [string, RegExp, (backup: Awaited<ReturnType<typeof backedUp>>) => void][] = [
    [
      'a changed byte in the snapshot',
      /missing or changed: socialith\.db/,
      ({ backupDir }) => {
        const path = join(backupDir, DB_FILE)
        const bytes = readFileSync(path)
        bytes.writeUInt8(bytes.readUInt8(bytes.length - 1) ^ 0xff, bytes.length - 1)
        writeFileSync(path, bytes)
      }
    ],
    [
      'a corrupt snapshot whose manifest hash was rewritten',
      /integrity check/,
      ({ backupDir }) => {
        const path = join(backupDir, DB_FILE)
        const bytes = readFileSync(path)
        const pageSize = bytes.readUInt16BE(16)
        bytes.fill(0xff, pageSize, pageSize * 2) // overwrite page 2, a b-tree page
        writeFileSync(path, bytes)
        rehashDb(backupDir)
      }
    ],
    [
      'a missing asset file',
      /missing or changed: workspaces\//,
      ({ backupDir, workspace, asset }) => rmSync(join(backupDir, assetRelPath(workspace.id, asset.sha256)))
    ],
    [
      'a draft whose workspace is missing',
      /foreign key check/,
      ({ backupDir }) => {
        const snapshot = new DatabaseSync(join(backupDir, DB_FILE), { enableForeignKeyConstraints: false })
        try {
          snapshot.prepare('INSERT INTO contents (id, workspace_id, created_at) VALUES (?, ?, ?)')
            .run(uuidv7(), uuidv7(), Date.now())
        } finally {
          snapshot.close()
        }
        rehashDb(backupDir)
      }
    ],
    [
      'a changed asset file',
      /missing or changed: workspaces\//,
      ({ backupDir, workspace, asset }) => writeFileSync(join(backupDir, assetRelPath(workspace.id, asset.sha256)), 'tampered')
    ],
    [
      'an asset row without its file in the manifest',
      /missing an asset file/,
      ({ backupDir, workspace, asset }) => {
        const rel = assetRelPath(workspace.id, asset.sha256)
        rmSync(join(backupDir, rel))
        editManifest(backupDir, (files) => delete files[rel])
      }
    ],
    [
      'a manifest entry outside the backup layout',
      /Unexpected file/,
      ({ backupDir }) => editManifest(backupDir, (files) => (files['../outside.db'] = files[DB_FILE]!))
    ],
    [
      'a migration this app does not know (newer schema)',
      /newer version/,
      ({ backupDir }) => {
        const snapshot = new DatabaseSync(join(backupDir, DB_FILE))
        snapshot.prepare(`INSERT INTO "${MIGRATIONS_TABLE}" (hash, created_at, name) VALUES (?, ?, ?)`).run('f'.repeat(64), 4102444800000, '21000101000000_future')
        snapshot.close()
        rehashDb(backupDir)
      }
    ]
  ]

  it.each(corruptions)('refuses a backup with %s and leaves current data untouched', async (_name, message, corrupt) => {
    const backup = await backedUp()
    const { store, backupDir } = backup
    addWorkspace(store, 'Created after the backup')
    const before = state(store)

    corrupt(backup)
    await expect(restoreBackup(store, backupDir)).rejects.toThrow(message)

    expect(state(store)).toEqual(before)
    expect(readdirSync(backup.dataDir).some((name) => name.startsWith('restore-'))).toBe(false)
  })

  it.each([
    ['partway through moving the current data out', (dataDir: string) => (from: string) => from === join(dataDir, 'workspaces')],
    ['while moving the backup in', () => (from: string) => from.includes('restore-staging')]
  ])('puts the previous data back when a rename fails %s', async (_when, failOn) => {
    const { dataDir, store, backupDir } = await backedUp()
    addWorkspace(store, 'Created after the backup')
    const before = state(store)

    fsControl.failRename = failOn(dataDir)
    try {
      await expect(restoreBackup(store, backupDir)).rejects.toThrow('previous data was kept')
    } finally {
      fsControl.failRename = null
    }

    expect(state(store)).toEqual(before)
    addWorkspace(store, 'Still writable')
    expect(readdirSync(dataDir).some((name) => name.startsWith('restore-previous-'))).toBe(false)
    await restoreBackup(store, backupDir)
    expect(state(store).workspaces.map((w) => w.name)).toEqual(['Northwind Studio'])
  })

  it('matches migrations by name, so line endings do not matter', async () => {
    const crlf = join(tempDir(), 'migrations')
    cpSync(migrations, crlf, { recursive: true })
    for (const name of readdirSync(crlf)) {
      const file = join(crlf, name, 'migration.sql')
      writeFileSync(file, readFileSync(file, 'utf8').replace(/\r?\n/g, '\r\n'))
    }
    const { dataDir, store, backupDir } = await backedUp()
    store.close()

    const reopened = open(dataDir, crlf)
    expect(appliedMigrationNames(reopened)).toEqual(migrationNames)
    await restoreBackup(reopened, backupDir)
  })

  it('refuses to open data written by a newer version', () => {
    const newer = join(tempDir(), 'migrations')
    cpSync(migrations, newer, { recursive: true })
    mkdirSync(join(newer, '20991231000000_extra'))
    writeFileSync(join(newer, '20991231000000_extra', 'migration.sql'), 'CREATE TABLE `extra` (`id` text PRIMARY KEY);')
    const dataDir = tempDir()
    open(dataDir, newer).close()

    expect(() => openStore(dataDir, migrations)).toThrow('newer version')
  })

  it('snapshots the database before applying a new migration and keeps the last three snapshots', () => {
    const folder = join(tempDir(), 'migrations')
    cpSync(migrations, folder, { recursive: true })
    const dataDir = tempDir()
    open(dataDir, folder).close()

    const backups = join(dataDir, 'backups')
    mkdirSync(backups)
    for (const day of ['01', '02', '03']) writeFileSync(join(backups, `pre-migration-2000-01-${day}.db`), '')
    mkdirSync(join(folder, '20991231000000_extra'))
    writeFileSync(join(folder, '20991231000000_extra', 'migration.sql'), 'CREATE TABLE `extra` (`id` text PRIMARY KEY);')
    const store = open(dataDir, folder)

    const kept = readdirSync(backups)
    expect(kept).toHaveLength(3)
    expect(kept.slice(0, 2)).toEqual(['pre-migration-2000-01-02.db', 'pre-migration-2000-01-03.db'])
    const snapshot = new DatabaseSync(join(backups, kept[2]!), { readOnly: true })
    expect(count(snapshot, "SELECT count(*) n FROM sqlite_master WHERE name = 'extra'")).toBe(0)
    snapshot.close()
    expect(count(store.client, "SELECT count(*) n FROM sqlite_master WHERE name = 'extra'")).toBe(1)
  })

  it('creates time-ordered UUIDv7 ids', () => {
    const earlier = uuidv7(1_700_000_000_000)
    const later = uuidv7(1_700_000_000_001)
    expect(earlier < later).toBe(true)
    expect(earlier).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(earlier.replace(/-/g, '').slice(0, 12)).toBe((1_700_000_000_000).toString(16).padStart(12, '0'))
  })
})
