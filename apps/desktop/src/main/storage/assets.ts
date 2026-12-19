import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { and, eq } from 'drizzle-orm'
import { assets, type Asset, uuidv7 } from './schema'
import type { Store } from './store'

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const SHA256 = /^[0-9a-f]{64}$/

/** Relative path of an asset file inside the data folder (and inside a backup). */
export function assetRelPath(workspaceId: string, sha256: string): string {
  // The ids become path segments, so refuse anything that is not an id.
  if (!ID.test(workspaceId) || !SHA256.test(sha256)) throw new Error('Invalid asset reference')
  return `workspaces/${workspaceId}/assets/${sha256}`
}

export const assetPath = (store: Store, workspaceId: string, sha256: string): string =>
  join(store.dataDir, assetRelPath(workspaceId, sha256))

export interface AssetInput {
  mime: string
  origin: Asset['origin']
  originalName?: string
}

/**
 * Copies a file into the workspace, addressed by its SHA-256. Importing the same content into the same
 * workspace again returns the existing asset. Callers can verify the exact staged bytes before storage.
 */
export async function importAsset(
  store: Store,
  workspaceId: string,
  sourcePath: string,
  input: AssetInput | ((stagedPath: string) => Promise<AssetInput>)
): Promise<Asset> {
  // The temp file stays inside the data folder, so the final rename is atomic (same volume).
  const tmpDir = join(store.dataDir, 'tmp')
  mkdirSync(tmpDir, { recursive: true })
  const tmp = join(tmpDir, uuidv7())
  const hash = createHash('sha256')
  let size = 0
  const measure = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      hash.update(chunk)
      size += chunk.length
      done(null, chunk)
    }
  })

  try {
    await pipeline(createReadStream(sourcePath), measure, createWriteStream(tmp))
    const metadata = typeof input === 'function' ? await input(tmp) : input
    const sha256 = hash.digest('hex')
    const target = assetPath(store, workspaceId, sha256)
    return store.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(assets)
        .where(and(eq(assets.workspaceId, workspaceId), eq(assets.sha256, sha256)))
        .get()
      if (existing) return existing
      // Insert first: an unknown workspace fails on the foreign key before any file moves.
      const row = tx.insert(assets).values({ workspaceId, sha256, size, ...metadata }).returning().get()
      mkdirSync(dirname(target), { recursive: true })
      renameSync(tmp, target)
      return row
    }, { behavior: 'immediate' })
  } finally {
    rmSync(tmp, { force: true })
  }
}

export function listAssets(store: Store, workspaceId: string): Asset[] {
  return store.db.select().from(assets).where(eq(assets.workspaceId, workspaceId)).all()
}

export function getAsset(store: Store, workspaceId: string, assetId: string): Asset | undefined {
  return store.db.select().from(assets).where(and(eq(assets.workspaceId, workspaceId), eq(assets.id, assetId))).get()
}
