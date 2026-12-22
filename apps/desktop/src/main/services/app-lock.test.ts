import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createAppLock } from './app-lock'

// Low cost keeps the tests fast; production uses the OWASP minimum.
const options = { cost: { N: 2 ** 10, r: 8, p: 1 }, wrongDelayMs: 0 }
const fileIn = () => join(mkdtempSync(join(tmpdir(), 'socialith-lock-')), 'app-lock.json')

describe('app lock', () => {
  it('starts and stays unlocked without a password', async () => {
    const lock = createAppLock(fileIn(), options)
    await expect(lock.signOut()).resolves.toBe('no-password')
    expect(lock.status()).toEqual({ hasPassword: false, locked: false })
  })

  it('serializes sign-out against password changes and requires a fresh unlock', async () => {
    const lock = createAppLock(fileIn(), options)
    await lock.setPassword(null, 'first password')

    const signingOut = lock.signOut()
    // An unlock call made before the sign-out takes effect cannot unlock the next session.
    const staleUnlock = lock.unlock('first password')
    const removal = lock.removePassword('first password')
    await expect(removal).rejects.toThrow('App locked')
    await expect(staleUnlock).resolves.toBe('unlocked')
    await expect(signingOut).resolves.toBe('signed-out')
    expect(lock.status()).toEqual({ hasPassword: true, locked: true })
    await expect(lock.setPassword('first password', 'second password')).rejects.toThrow('App locked')
    await expect(lock.unlock('wrong password')).resolves.toBe('wrong')
    await expect(lock.unlock('first password')).resolves.toBe('unlocked')
  })

  it('locks the next start once a password is set, and unlocks only with that password', async () => {
    const file = fileIn()
    await expect(createAppLock(file, options).setPassword(null, 'correct horse')).resolves.toBe('saved')
    expect(readFileSync(file, 'utf8')).not.toContain('correct horse')

    const next = createAppLock(file, options)
    expect(next.status()).toEqual({ hasPassword: true, locked: true })
    await expect(next.unlock('wrong password')).resolves.toBe('wrong')
    await expect(next.unlock('correct hors')).resolves.toBe('wrong')
    expect(next.isLocked()).toBe(true)
    await expect(next.unlock('correct horse')).resolves.toBe('unlocked')
    expect(next.isLocked()).toBe(false)
  })

  it('needs the current password to change or remove it', async () => {
    const file = fileIn()
    const lock = createAppLock(file, options)
    await lock.setPassword(null, 'first password')
    await expect(lock.setPassword(null, 'second password')).resolves.toBe('wrong')
    await expect(lock.setPassword('not it', 'second password')).resolves.toBe('wrong')
    await expect(lock.setPassword('first password', 'second password')).resolves.toBe('saved')
    await expect(lock.removePassword('first password')).resolves.toBe('wrong')
    await expect(lock.removePassword('second password')).resolves.toBe('removed')
    expect(lock.status().hasPassword).toBe(false)
    expect(createAppLock(file, options).isLocked()).toBe(false)
  })

  it('stays locked when the password file is corrupt', async () => {
    const file = fileIn()
    writeFileSync(file, '{"v":1,"salt":"x"}')
    const lock = createAppLock(file, options)
    expect(lock.isLocked()).toBe(true)
    await expect(lock.unlock('anything at all')).resolves.toBe('wrong')
    expect(lock.isLocked()).toBe(true)
  })
})
