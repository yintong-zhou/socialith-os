import { z } from 'zod'

export const PROFILE_DISPLAY_NAME_MAX = 100
export const displayNameSchema = z.string().trim().min(1).max(PROFILE_DISPLAY_NAME_MAX)

export type LocalProfile = {
  displayName: string
}
