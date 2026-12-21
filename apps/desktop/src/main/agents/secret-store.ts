import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import type { SafeStorage } from 'electron'
import type { SecretSaveResult } from '../../shared/ai-provider'

/** Printable ASCII only: no whitespace or control characters (ADR 0006). */
const KEY_PATTERN = /^[\x21-\x7E]{1,512}$/

export type { SecretSaveResult }

type Deps = {
  safeStorage: Pick<SafeStorage, 'isEncryptionAvailable' | 'encryptString' | 'decryptString' | 'getSelectedStorageBackend'>
  /** Absolute path of the encrypted file, e.g. `<userData>/openrouter-key.bin`. */
  file: string
  platform?: NodeJS.Platform
}

/** One API key encrypted with Electron safeStorage. Main only: the plaintext never leaves this process. */
export function createSecretStore({ safeStorage, file, platform = process.platform }: Deps) {
  // On Linux without a keyring, safeStorage falls back to a hardcoded password, which is not encryption.
  const isEncryptionAvailable = () =>
    safeStorage.isEncryptionAvailable() && !(platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')

  /** Null when no key is stored or it cannot be decrypted. The error is never surfaced. */
  async function read(): Promise<string | null> {
    if (!isEncryptionAvailable()) return null
    try {
      return safeStorage.decryptString(await readFile(file))
    } catch {
      return null
    }
  }

  return {
    read,
    isEncryptionAvailable,
    async save(key: string): Promise<SecretSaveResult> {
      const value = key.trim()
      if (!KEY_PATTERN.test(value)) return 'invalid'
      if (!isEncryptionAvailable()) return 'encryption_unavailable'
      const temp = file + '.tmp'
      await writeFile(temp, safeStorage.encryptString(value), { mode: 0o600 })
      await rename(temp, file)
      return 'saved'
    },
    isConfigured: async () => (await read()) !== null,
    async clear(): Promise<void> {
      await rm(file, { force: true })
    }
  }
}

export type SecretStore = ReturnType<typeof createSecretStore>
