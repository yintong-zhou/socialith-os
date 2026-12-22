import { z } from 'zod'

export const APP_PASSWORD_MIN = 8
export const APP_PASSWORD_MAX = 256

/** Never trimmed: spaces are part of a password. */
export const passwordSchema = z.string().min(1).max(APP_PASSWORD_MAX)
export const newPasswordSchema = z.string().min(APP_PASSWORD_MIN).max(APP_PASSWORD_MAX)

export type AppLockStatus = { hasPassword: boolean; locked: boolean }
export type SignOutResult = 'signed-out' | 'no-password'
export type UnlockResult = 'unlocked' | 'wrong'
export type SetPasswordResult = 'saved' | 'wrong'
export type RemovePasswordResult = 'removed' | 'wrong'
