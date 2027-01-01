import { createHash } from 'node:crypto'
import { cpSync, createReadStream, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { join, win32 } from 'node:path'
import { and, asc, eq } from 'drizzle-orm'
import { MAX_DRAFT_ASSETS, studioDraftFields, type DraftFields, type StudioAsset, type StudioLibrary, type StudioVersion, type TemplateInput } from '../../shared/studio'
import type { BackgroundProvenance } from '../../shared/studio-render'
import { assetPath, getAsset, listAssets } from '../storage/assets'
import { contentTemplates, draftResearchIdeas, researchIdeas, type Asset } from '../storage/schema'
import type { Store } from '../storage/store'
import { createDraft, getDraftVersion, getWorkspace, listDrafts } from './drafts'
import { fillPlanSlot, listPlanSlots } from './plan-slots'
import { researchReferenceFields } from './research'
import { inspectMedia, StudioFailure } from './studio-media'

export function studioAsset(asset: Asset): StudioAsset {
  const { id, mime, size, origin, originalName, voice, aiImage, backgroundProvenance } = asset
  return {
    id, mime, size, origin, originalName: originalName ? win32.basename(originalName) : null, ...(voice && { syntheticVoice: voice.voiceName }),
    ...(aiImage && { aiImage: { prompt: aiImage.prompt, onlyAi: aiImage.onlyAi } }), ...(backgroundProvenance?.ai && { aiBackground: true as const })
  }
}

export function readStudioLibrary(store: Store, workspaceId: string): StudioLibrary {
  getWorkspace(store, workspaceId)
  const templates = store.db.select({
    id: contentTemplates.id, name: contentTemplates.name, caption: contentTemplates.caption,
    script: contentTemplates.script, format: contentTemplates.format
  }).from(contentTemplates).where(eq(contentTemplates.workspaceId, workspaceId)).orderBy(asc(contentTemplates.name)).all()

  const links = store.db.select({ draftId: draftResearchIdeas.draftId, idea: researchReferenceFields }).from(draftResearchIdeas)
    .innerJoin(researchIdeas, and(eq(researchIdeas.id, draftResearchIdeas.ideaId), eq(researchIdeas.workspaceId, draftResearchIdeas.workspaceId)))
    .where(eq(draftResearchIdeas.workspaceId, workspaceId)).all()
  const draftIdeas = Object.fromEntries(links.map(({ draftId, idea }) => [draftId, idea]))
  const draftSlots = Object.fromEntries(listPlanSlots(store, workspaceId).flatMap((slot) => slot.draftId ? [[slot.draftId, slot]] : []))
  return { drafts: listDrafts(store, workspaceId), draftIdeas, draftSlots, assets: listAssets(store, workspaceId).map(studioAsset), templates }
}

export function createStudioDraft(store: Store, workspaceId: string, fields: DraftFields, ideaId?: string, slotId?: string) {
  if (!ideaId && !slotId) return createDraft(store, workspaceId, fields)
  return store.db.transaction((tx) => {
    if (ideaId && !tx.select({ id: researchIdeas.id }).from(researchIdeas)
      .where(and(eq(researchIdeas.id, ideaId), eq(researchIdeas.workspaceId, workspaceId))).get()) throw new StudioFailure('ideaMissing')
    const draft = createDraft({ db: tx }, workspaceId, fields)
    if (ideaId) tx.insert(draftResearchIdeas).values({ draftId: draft.id, workspaceId, ideaId }).run()
    if (slotId) fillPlanSlot(tx, workspaceId, slotId, draft.id)
    return draft
  }, { behavior: 'immediate' })
}

export function saveStudioTemplate(store: Store, workspaceId: string, input: TemplateInput) {
  getWorkspace(store, workspaceId)
  const template = store.db.insert(contentTemplates).values({ ...input, workspaceId })
    .onConflictDoNothing({ target: [contentTemplates.workspaceId, contentTemplates.name] })
    .returning().get()
  if (!template) throw new StudioFailure('templateExists')
  const { id, name, caption, script, format } = template
  return { id, name, caption, script, format }
}

function validateExportFields(version: StudioVersion): void {
  if (version.format === null) throw new StudioFailure('formatRequired')
  if (!version.caption.trim()) throw new StudioFailure('captionRequired')
  if (!studioDraftFields.safeParse({
    platform: version.platform, format: version.format, caption: version.caption, script: version.script, assetIds: version.assetIds
  }).success) throw new StudioFailure('operationFailed')
  const count = version.assetIds.length
  if (version.format === 'image' && count !== 1) throw new StudioFailure('mediaForImage')
  if (version.format === 'reel' && count !== 1) throw new StudioFailure('mediaForReel')
  if (version.format === 'carousel' && (count < 2 || count > MAX_DRAFT_ASSETS)) {
    throw new StudioFailure('mediaForCarousel')
  }
}

function validateMediaFormat(mime: string, format: StudioVersion['format']): void {
  if (format === 'image' && mime === 'video/mp4') throw new StudioFailure('mediaForImage')
  if (format === 'reel' && mime !== 'video/mp4') throw new StudioFailure('mediaForReel')
}

async function copyPackageAsset(
  store: Store, workspaceId: string, asset: Asset, staging: string, index: number, format: StudioVersion['format'],
  backgroundProvenance?: BackgroundProvenance
) {
  const source = assetPath(store, workspaceId, asset.sha256)
  const stagedFile = join(staging, String(index + 1).padStart(2, '0'))
  await copyFile(source, stagedFile)
  const media = await inspectMedia(stagedFile)
  validateMediaFormat(media.mime, format)

  const hash = createHash('sha256')
  for await (const chunk of createReadStream(stagedFile)) hash.update(chunk)
  if (hash.digest('hex') !== asset.sha256 || media.size !== asset.size) throw new StudioFailure('assetMissing')

  const file = `media/${String(index + 1).padStart(2, '0')}.${media.extension}`
  await rename(stagedFile, join(staging, file))
  const { originalName, origin } = studioAsset(asset)
  return {
    file, originalName, mime: media.mime, size: media.size, sha256: asset.sha256, origin,
    ...(backgroundProvenance && { backgroundProvenance }),
    // Whoever publishes the package must be able to declare the voice and the AI image.
    ...(asset.voice && { voice: asset.voice }),
    ...(asset.aiImage && { aiImage: asset.aiImage })
  }
}

export async function prepareStudioPackage(store: Store, workspaceId: string, draftId: string, versionId: string) {
  const { version } = getDraftVersion(store, workspaceId, draftId, versionId)
  validateExportFields(version)
  const assets = version.assetIds.map((id) => {
    const asset = getAsset(store, workspaceId, id)
    if (!asset) throw new StudioFailure('assetMissing')
    return asset
  })
  for (const asset of assets) {
    const media = await inspectMedia(assetPath(store, workspaceId, asset.sha256))
    validateMediaFormat(media.mime, version.format)
  }
  return { workspaceId, draftId, version, assets }
}

function installApprovedPackage(staging: string, directory: string, folder: string): void {
  const target = join(directory, folder)
  try {
    renameSync(staging, target)
    return
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
  }

  // The approval transaction is still open while copying to a different volume.
  const destinationStaging = mkdtempSync(join(directory, '.socialith-export-'))
  try {
    cpSync(staging, destinationStaging, { recursive: true })
    renameSync(destinationStaging, target)
  } finally {
    rmSync(destinationStaging, { recursive: true, force: true })
  }
}

export async function exportStudioPackage(
  store: Store, { workspaceId, draftId, version, assets }: Awaited<ReturnType<typeof prepareStudioPackage>>, directory: string,
  release?: { reviewId: string; plannedAt: number | null; timeZone: string | null; account: string | null; finalize: (install: () => void) => void }
): Promise<{ folder: string }> {
  const stagingParent = release ? join(store.dataDir, 'tmp') : directory
  if (release) await mkdir(stagingParent, { recursive: true })
  const staging = await mkdtemp(join(stagingParent, '.socialith-export-'))
  try {
    await mkdir(join(staging, 'media'))
    const media: Awaited<ReturnType<typeof copyPackageAsset>>[] = []
    for (const [index, asset] of assets.entries()) {
      media.push(await copyPackageAsset(store, workspaceId, asset, staging, index, version.format, version.mediaProvenance?.[asset.id]))
    }
    const manifest = {
      schemaVersion: 1, workspaceId, draftId, versionId: version.id, revision: version.number,
      format: version.format, caption: version.caption, script: version.script, media,
      ...(release && { editorialApproval: { reviewId: release.reviewId, plannedAt: release.plannedAt, timeZone: release.timeZone, account: release.account } })
    }
    await writeFile(join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
    // To paste when posting by hand: in the manifest the line breaks are escaped.
    await writeFile(join(staging, 'caption.txt'), version.caption, { flag: 'wx' })
    // The operator posts a package by hand, so the name says when the export did not check an approval.
    const folder = `${release ? '' : 'review-only-'}socialith-v${version.number}-${staging.slice(-6)}`
    if (release) release.finalize(() => installApprovedPackage(staging, directory, folder))
    else await rename(staging, join(directory, folder))
    return { folder }
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}
