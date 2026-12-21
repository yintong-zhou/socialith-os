// YIN-60: the OpenRouter key store. safeStorage is faked; files go to a temp dir.
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createSecretStore } from './secret-store'

const KEY = 'sk-or-v1-synthetic0123456789'

function fakeSafeStorage(available = true, backend: 'basic_text' | 'gnome_libsecret' = 'gnome_libsecret') {
  return {
    isEncryptionAvailable: () => available,
    getSelectedStorageBackend: () => backend,
    encryptString: (text: string) => Buffer.from('enc:' + Buffer.from(text).toString('base64')),
    decryptString: (data: Buffer) => {
      const text = data.toString()
      if (!text.startsWith('enc:')) throw new Error('Error while decrypting the ciphertext')
      return Buffer.from(text.slice(4), 'base64').toString()
    }
  }
}

let dir: string
let file: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'secret-store-'))
  file = join(dir, 'openrouter-key.bin')
})
afterEach(() => rm(dir, { recursive: true, force: true }))

describe('createSecretStore', () => {
  it('saves the trimmed key encrypted and reads it back', async () => {
    const store = createSecretStore({ safeStorage: fakeSafeStorage(), file })
    expect(await store.isConfigured()).toBe(false)
    expect(await store.save('  ' + KEY + '\n')).toBe('saved')
    expect((await readFile(file)).toString()).not.toContain(KEY)
    expect(await readdir(dir)).toEqual(['openrouter-key.bin'])
    expect(await store.read()).toBe(KEY)
    expect(await store.isConfigured()).toBe(true)
    await store.clear()
    expect(await store.isConfigured()).toBe(false)
    await store.clear()
  })

  it.each(['', '   ', 'sk or', 'sk-\u0000x', 'sk-é', 'x'.repeat(513)])('rejects an invalid key %#', async (key) => {
    const store = createSecretStore({ safeStorage: fakeSafeStorage(), file })
    expect(await store.save(key)).toBe('invalid')
    expect(await readdir(dir)).toEqual([])
  })

  it('refuses to save without OS encryption', async () => {
    const store = createSecretStore({ safeStorage: fakeSafeStorage(false), file })
    expect(store.isEncryptionAvailable()).toBe(false)
    expect(await store.save(KEY)).toBe('encryption_unavailable')
    expect(await readdir(dir)).toEqual([])
  })

  it('treats the Linux basic_text backend as unavailable', async () => {
    const linux = createSecretStore({ safeStorage: fakeSafeStorage(true, 'basic_text'), file, platform: 'linux' })
    expect(linux.isEncryptionAvailable()).toBe(false)
    expect(await linux.save(KEY)).toBe('encryption_unavailable')
    const windows = createSecretStore({ safeStorage: fakeSafeStorage(true, 'basic_text'), file, platform: 'win32' })
    expect(windows.isEncryptionAvailable()).toBe(true)
  })

  it('returns null for an undecryptable file', async () => {
    await writeFile(file, 'garbage')
    const store = createSecretStore({ safeStorage: fakeSafeStorage(), file })
    expect(await store.read()).toBeNull()
    expect(await store.isConfigured()).toBe(false)
  })
})
