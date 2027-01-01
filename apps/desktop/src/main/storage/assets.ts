import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { and, eq, ne } from 'drizzle-orm'
import { assets, type Asset, uuidv7 } from './schema'
import type { Store } from './store'

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const SHA256 = /^[0-9a-f]{64}$/
/** Recordings for a Reel (YIN-81). The app writes them itself: they are never imported, attached or listed as media. */
export const VOICE_MIME = 'audio/mpeg'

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
  backgroundProvenance?: NonNullable<Asset['backgroundProvenance']>
  voice?: NonNullable<Asset['voice']>
  aiImage?: NonNullable<Asset['aiImage']>
}

type AssetSource = { sourcePath: string; input: AssetInput | ((stagedPath: string) => Promise<AssetInput>) }
type StagedAsset = AssetInput & { path: string; sha256: string; size: number }

/**
 * Copies a file into the workspace, addressed by its SHA-256. Importing the same content into the same
 * workspace again returns the existing asset. Callers can verify the exact staged bytes before storage.
 */
export async function importAsset(
  store: Store,
  workspaceId: string,
  sourcePath: string,
  input: AssetSource['input']
): Promise<Asset> {
  const [asset] = await importAssets(store, workspaceId, [{ sourcePath, input }])
  return asset!
}

async function stageAsset(tmpDir: string, { sourcePath, input }: AssetSource): Promise<StagedAsset> {
  const path = join(tmpDir, uuidv7())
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
    await pipeline(createReadStream(sourcePath), measure, createWriteStream(path))
    const metadata = typeof input === 'function' ? await input(path) : input
    return { ...metadata, path, sha256: hash.digest('hex'), size }
  } catch (error) {
    rmSync(path, { force: true })
    throw error
  }
}

/** Publishes a batch to the asset library in order after all its files have been staged and validated. */
export async function importAssets(store: Store, workspaceId: string, sources: readonly AssetSource[]): Promise<Asset[]> {
  const connection = store.client
  const tmpDir = join(store.dataDir, 'tmp')
  mkdirSync(tmpDir, { recursive: true })
  const staged: StagedAsset[] = []
  try {
    for (const source of sources) staged.push(await stageAsset(tmpDir, source))
    if (connection !== store.client || !connection.isOpen) throw new Error('Asset store changed during import')
    return store.db.transaction((tx) => {
      const installed: string[] = []
      try {
        return staged.map(({ path, sha256, ...metadata }) => {
          const target = assetPath(store, workspaceId, sha256)
          const existing = tx.select().from(assets)
            .where(and(eq(assets.workspaceId, workspaceId), eq(assets.sha256, sha256))).get()
          if (existing) {
            if (metadata.backgroundProvenance &&
                JSON.stringify(existing.backgroundProvenance) !== JSON.stringify(metadata.backgroundProvenance)) {
              throw new Error('Generated asset provenance does not match the stored asset')
            }
            return existing
          }
          const row = tx.insert(assets).values({ workspaceId, sha256, ...metadata }).returning().get()
          mkdirSync(dirname(target), { recursive: true })
          renameSync(path, target)
          installed.push(target)
          return row
        })
      } catch (error) {
        for (const target of installed) rmSync(target, { force: true })
        throw error
      }
    }, { behavior: 'immediate' })
  } finally {
    for (const { path } of staged) rmSync(path, { force: true })
  }
}

/** The media of a workspace, without its voice recordings. */
export function listAssets(store: Store, workspaceId: string): Asset[] {
  return store.db.select().from(assets).where(and(eq(assets.workspaceId, workspaceId), ne(assets.mime, VOICE_MIME))).all()
}

export function getAsset(store: Store, workspaceId: string, assetId: string): Asset | undefined {
  return store.db.select().from(assets).where(and(eq(assets.workspaceId, workspaceId), eq(assets.id, assetId))).get()
}
