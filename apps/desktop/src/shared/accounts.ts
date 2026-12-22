import { z } from 'zod'
import { PLATFORMS, type Platform } from './studio'

// Social accounts of a workspace. A record names an account; it holds no credentials and is not an API connection (YIN-62).

export const ACCOUNT_FOCUS_MAX = 200

/** An Instagram username, with or without the @, stored without it and in lower case. */
export const accountHandle = z.string().trim().toLowerCase().transform((value) => value.replace(/^@/, ''))
  .pipe(z.string().regex(/^(?!\.)(?!.*\.\.)[a-z0-9._]{1,30}(?<!\.)$/))

export const accountInput = z.strictObject({
  platform: z.enum(PLATFORMS),
  handle: accountHandle,
  /** What this account is for within the workspace's strategy. Optional. */
  focus: z.string().trim().max(ACCOUNT_FOCUS_MAX)
})
export type AccountInput = z.infer<typeof accountInput>
export type SocialAccount = { id: string; platform: Platform; handle: string; focus: string }
