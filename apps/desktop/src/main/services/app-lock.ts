import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import type { AppLockStatus, RemovePasswordResult, SetPasswordResult, SignOutResult, UnlockResult } from '../../shared/app-lock'

type Cost = { N: number; r: number; p: number }

// OWASP minimum for scrypt: N=2^17, r=8, p=1 (128 MiB, a few hundred ms).
const DEFAULT_COST: Cost = { N: 2 ** 17, r: 8, p: 1 }
const KEY_LENGTH = 32

// Bounds keep a tampered file from asking for gigabytes of memory.
const record = z.object({
  v: z.literal(1),
  salt: z.base64(),
  hash: z.base64(),
  N: z.number().int().min(2).max(2 ** 18),
  r: z.number().int().min(1).max(16),
  p: z.number().int().min(1).max(4)
})

function derive(password: string, salt: Buffer, { N, r, p }: Cost): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFC'), salt, KEY_LENGTH, { N, r, p, maxmem: 256 * N * r }, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

/**
 * App lock (SECURITY.md §6): a scrypt verifier in `file`. The app starts locked when the file exists.
 * It gates the app, it does not encrypt data. Deleting the file removes the password.
 */
export function createAppLock(file: string, { cost = DEFAULT_COST, wrongDelayMs = 1000 } = {}) {
  // Fail closed: an unreadable or corrupt file keeps the app locked until it is deleted.
  let locked = existsSync(file)
  let queue: Promise<unknown> = Promise.resolve()

  // One check at a time, so the delay after a wrong password also slows parallel guesses.
  function serial<T>(task: () => Promise<T>): Promise<T> {
    const next = queue.then(task, task)
    queue = next.catch(() => undefined)
    return next
  }

  async function verify(password: string): Promise<boolean> {
    let ok: boolean
    try {
      const stored = record.parse(JSON.parse(readFileSync(file, 'utf8')))
      const expected = Buffer.from(stored.hash, 'base64')
      const actual = await derive(password, Buffer.from(stored.salt, 'base64'), stored)
      ok = actual.length === expected.length && timingSafeEqual(actual, expected)
    } catch {
      ok = false
    }
    if (!ok) await delay(wrongDelayMs)
    return ok
  }

  return {
    isLocked: () => locked,
    status: (): AppLockStatus => ({ hasPassword: existsSync(file), locked }),
    signOut: () => serial(async (): Promise<SignOutResult> => {
      if (!locked && !existsSync(file)) return 'no-password'
      locked = true
      return 'signed-out'
    }),
    unlock: async (password: string): Promise<UnlockResult> => {
      if (!locked) return 'unlocked'
      return serial(async () => {
        if (!locked) return 'unlocked'
        if (!(await verify(password))) return 'wrong'
        locked = false
        return 'unlocked'
      })
    },
    setPassword: (current: string | null, next: string) => serial(async (): Promise<SetPasswordResult> => {
      if (locked) throw new Error('App locked')
      if (existsSync(file) && (current === null || !(await verify(current)))) return 'wrong'
      const salt = randomBytes(16)
      const hash = await derive(next, salt, cost)
      const temp = `${file}.tmp`
      writeFileSync(temp, JSON.stringify({ v: 1, salt: salt.toString('base64'), hash: hash.toString('base64'), ...cost }), { mode: 0o600 })
      renameSync(temp, file)
      return 'saved'
    }),
    removePassword: (current: string) => serial(async (): Promise<RemovePasswordResult> => {
      if (locked) throw new Error('App locked')
      if (!(await verify(current))) return 'wrong'
      rmSync(file, { force: true })
      return 'removed'
    })
  }
}

export type AppLock = ReturnType<typeof createAppLock>
