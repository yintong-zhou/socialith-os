import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, isAbsolute, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'
import { createDraft, ensureWorkspace } from '../services/drafts'
import { decideEditorialReview, exportApprovedPackage, submitEditorialReview } from '../services/editorial'
import { inspectMedia, readStudioPreview } from '../services/studio-media'
import { importAsset } from '../storage/assets'
import { openStore } from '../storage/store'
import { renderLocalPilot } from './local-pilot'

const ffmpegPath = process.env['SOCIALITH_PILOT_FFMPEG']
const ffprobePath = process.env['SOCIALITH_PILOT_FFPROBE']
const outputParent = resolve(process.env['SOCIALITH_PILOT_OUTPUT'] ?? '../../.tmp/yin-48')
const runCommand = promisify(execFile)

const topic = 'Field Notes / Hike kit'
const panels = [
  { headline: 'A lighter day pack', body: 'Start with the trail you will actually walk.' },
  { headline: 'Pack for the weather', body: 'Bring water, a warm layer and the map for your route.' },
  { headline: 'Check the fit', body: 'Walk around the block before you head for the hills.' }
]

async function probe(path: string) {
  const { stdout } = await runCommand(ffprobePath!, [
    '-v', 'error', '-protocol_whitelist', 'file',
    '-show_entries', 'stream=codec_name,codec_type,width,height,pix_fmt,avg_frame_rate,nb_frames,duration',
    '-of', 'json', path
  ], { windowsHide: true, timeout: 10_000 })
  return JSON.parse(stdout) as unknown
}

async function verifyEditorialExport(format: 'carousel' | 'reel', files: string[]) {
  const root = await mkdtemp(join(tmpdir(), 'socialith-render-qa-'))
  const store = openStore(join(root, 'data'), join(import.meta.dirname, '../../../drizzle'))
  try {
    const workspaceId = ensureWorkspace(store, 'Synthetic render QA').id
    const otherWorkspaceId = ensureWorkspace(store, 'Second synthetic workspace').id
    const assetIds: string[] = []
    for (const path of files) {
      const asset = await importAsset(store, workspaceId, path, async (stagedPath) => {
        const { mime } = await inspectMedia(stagedPath)
        return { mime, origin: 'generated', originalName: basename(path) }
      })
      const preview = await readStudioPreview(store, workspaceId, asset.id)
      expect(preview.mime).toBe(asset.mime)
      expect(Buffer.from(preview.bytes).equals(await readFile(path))).toBe(true)
      await expect(readStudioPreview(store, otherWorkspaceId, asset.id)).rejects.toMatchObject({ code: 'assetMissing' })
      assetIds.push(asset.id)
    }
    const draft = createDraft(store, workspaceId, { format, assetIds, caption: 'Synthetic render QA' })
    const ref = { draftId: draft.id, versionId: draft.version.id }
    const submitted = await submitEditorialReview(store, workspaceId, ref, null)
    const review = { ...ref, reviewId: submitted.entry.review!.id }
    const exportsRoot = join(root, 'exports')
    await mkdir(exportsRoot)
    const chooseDirectory = async () => exportsRoot
    await expect(exportApprovedPackage(store, workspaceId, review, chooseDirectory)).rejects.toMatchObject({ code: 'approvalRequired' })
    await decideEditorialReview(store, workspaceId, review, 'approved', async () => true)
    const exported = await exportApprovedPackage(store, workspaceId, review, chooseDirectory)
    const exportedFolder = join(exportsRoot, exported!.folder)
    for (const [index, path] of files.entries()) {
      const name = `${String(index + 1).padStart(2, '0')}.${format === 'reel' ? 'mp4' : 'jpg'}`
      expect((await readFile(join(exportedFolder, 'media', name))).equals(await readFile(path))).toBe(true)
    }
  } finally {
    store.close()
    await rm(root, { recursive: true, force: true })
  }
}

it.skipIf(ffmpegPath === undefined && ffprobePath === undefined)('renders, probes and exports a Reel and carousel locally', async () => {
  if (!ffmpegPath || !ffprobePath || !isAbsolute(ffprobePath)) throw new Error('Provide absolute FFmpeg and ffprobe paths')
  const output = await renderLocalPilot({
    ffmpegPath, outputParent, carousel: { topic, slides: panels }, reel: { topic, scenes: panels }
  })
  expect(await probe(output.video)).toMatchObject({ streams: [{
    codec_type: 'video', codec_name: 'h264', width: 1080, height: 1920, pix_fmt: 'yuv420p',
    avg_frame_rate: '24/1', nb_frames: '144', duration: '6.000000'
  }] })
  expect(await probe(output.poster)).toMatchObject({ streams: [{ codec_name: 'mjpeg', width: 1080, height: 1920 }] })
  expect(output.slides).toHaveLength(3)
  for (const path of output.slides) {
    expect(await probe(path)).toMatchObject({ streams: [{ codec_name: 'mjpeg', width: 1080, height: 1350 }] })
  }
  await verifyEditorialExport('reel', [output.video])
  await verifyEditorialExport('carousel', output.slides)
  console.log(`Render artifacts: ${output.directory}`)
}, 180_000)
