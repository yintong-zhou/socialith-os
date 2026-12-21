import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { createBackup, restoreBackup } from '../storage/backup'
import { workspaces } from '../storage/schema'
import { openStore, type Store } from '../storage/store'
import { createProfile, readProfile, updateProfile } from './profile'

const migrations = join(import.meta.dirname, '../../../drizzle')
const dirs: string[] = []
const stores: Store[] = []
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'socialith-profile-'))
  dirs.push(dir)
  return dir
}
const open = (dir: string, folder = migrations) => {
  const store = openStore(dir, folder)
  stores.push(store)
  return store
}
afterEach(() => {
  for (const store of stores.splice(0)) if (store.client.isOpen) store.close()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

it('migrates existing workspace data without creating a profile', () => {
  const prior = temp()
  for (const name of readdirSync(migrations)) {
    if (!name.endsWith('_local_profile')) cpSync(join(migrations, name), join(prior, name), { recursive: true })
  }
  const dir = temp()
  const old = open(dir, prior)
  const workspace = old.db.insert(workspaces).values({ name: 'Existing' }).returning().get()
  old.close()
  const store = open(dir)
  expect(readProfile(store)).toBeNull()
  expect(store.db.select().from(workspaces).all()).toEqual([workspace])
  expect(readdirSync(join(dir, 'backups'))).toHaveLength(1)
})

it('preserves the first created profile, enforces the singleton, and persists updates', () => {
  const dir = temp()
  const first = open(dir)
  const second = open(dir)
  expect(() => updateProfile(first, 'Missing')).toThrow()
  expect(readProfile(first)).toBeNull()
  expect(createProfile(first, '  First  ')).toEqual({ displayName: 'First' })
  expect(createProfile(second, 'Second')).toEqual({ displayName: 'First' })
  expect(() => first.client.prepare('INSERT INTO local_profile (id, display_name) VALUES (2, ?)').run('Other')).toThrow()
  expect(() => createProfile(first, '   ')).toThrow()
  expect(() => updateProfile(first, 'x'.repeat(101))).toThrow()
  expect(updateProfile(second, ' Updated ')).toEqual({ displayName: 'Updated' })
  first.close()
  second.close()
  expect(readProfile(open(dir))).toEqual({ displayName: 'Updated' })
})

it('restores the profile from a backup', async () => {
  const store = open(temp())
  createProfile(store, 'Original')
  const backup = join(temp(), 'backup')
  await createBackup(store, backup)
  updateProfile(store, 'Changed')
  await restoreBackup(store, backup)
  expect(readProfile(store)).toEqual({ displayName: 'Original' })
})
