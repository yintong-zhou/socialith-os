import { eq } from 'drizzle-orm'
import { displayNameSchema, type LocalProfile } from '../../shared/profile'
import { localProfile } from '../storage/schema'
import type { Store } from '../storage/store'

export function readProfile(store: Store): LocalProfile | null {
  return store.db.select({ displayName: localProfile.displayName }).from(localProfile).get() ?? null
}

export function createProfile(store: Store, displayName: string): LocalProfile {
  const name = displayNameSchema.parse(displayName)
  return store.db.transaction((tx) => {
    tx.insert(localProfile).values({ id: 1, displayName: name }).onConflictDoNothing().run()
    return tx.select({ displayName: localProfile.displayName }).from(localProfile).get()!
  })
}

export function updateProfile(store: Store, displayName: string): LocalProfile {
  const name = displayNameSchema.parse(displayName)
  const updated = store.db.update(localProfile).set({ displayName: name }).where(eq(localProfile.id, 1))
    .returning({ displayName: localProfile.displayName }).get()
  if (!updated) throw new Error('Local profile does not exist')
  return updated
}
