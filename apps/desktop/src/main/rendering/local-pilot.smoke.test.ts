import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'
import { createDraft, ensureWorkspace, reviseDraft } from '../services/drafts'
import { decideEditorialReview, exportApprovedPackage, submitEditorialReview } from '../services/editorial'
import { readStudioPreview } from '../services/studio-media'
import { createStudioRenderer } from '../services/studio-render'
import { openStore } from '../storage/store'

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

async function renderAndVerifyEditorialExport(format: 'carousel' | 'reel', output: string) {
  const root = await mkdtemp(join(tmpdir(), 'socialith-render-qa-'))
  const store = openStore(join(root, 'data'), join(import.meta.dirname, '../../../drizzle'))
  try {
    const workspaceId = ensureWorkspace(store, 'Synthetic render QA').id
    const otherWorkspaceId = ensureWorkspace(store, 'Second synthetic workspace').id
    const render = createStudioRenderer(store, ffmpegPath)
    const input = { format, topic, panels }
    const pending = render(workspaceId, input)
    await expect(render(workspaceId, input)).rejects.toMatchObject({ code: 'renderBusy' })
    const assets = await pending
    expect(assets).toHaveLength(format === 'reel' ? 1 : 3)
    for (const asset of assets) {
      expect(asset.origin).toBe('generated')
      const preview = await readStudioPreview(store, workspaceId, asset.id)
      expect(preview.mime).toBe(asset.mime)
      await writeFile(join(output, asset.originalName!), preview.bytes, { flag: 'wx' })
      await expect(readStudioPreview(store, otherWorkspaceId, asset.id)).rejects.toMatchObject({ code: 'assetMissing' })
    }
    const draft = createDraft(store, workspaceId, { format, assetIds: assets.map(({ id }) => id), caption: 'Synthetic render QA' })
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
    for (const [index, asset] of assets.entries()) {
      const name = `${String(index + 1).padStart(2, '0')}.${format === 'reel' ? 'mp4' : 'jpg'}`
      expect((await readFile(join(exportedFolder, 'media', name))).equals(await readFile(join(output, asset.originalName!)))).toBe(true)
    }
    reviseDraft(store, workspaceId, { draftId: draft.id, caption: 'Revised synthetic draft' })
    await expect(exportApprovedPackage(store, workspaceId, review, chooseDirectory)).rejects.toMatchObject({ code: 'reviewChanged' })
  } finally {
    store.close()
    await rm(root, { recursive: true, force: true })
  }
}

it.skipIf(ffmpegPath === undefined && ffprobePath === undefined)('renders, probes and exports a Reel and carousel locally', async () => {
  if (!ffmpegPath || !ffprobePath || !isAbsolute(ffprobePath)) throw new Error('Provide absolute FFmpeg and ffprobe paths')
  await mkdir(outputParent, { recursive: true })
  const output = await mkdtemp(join(outputParent, 'render-'))
  await renderAndVerifyEditorialExport('reel', output)
  await renderAndVerifyEditorialExport('carousel', output)
  expect(await probe(join(output, 'reel.mp4'))).toMatchObject({ streams: [{
    codec_type: 'video', codec_name: 'h264', width: 1080, height: 1920, pix_fmt: 'yuv420p',
    avg_frame_rate: '24/1', nb_frames: '144', duration: '6.000000'
  }] })
  for (const name of ['slide-01.jpg', 'slide-02.jpg', 'slide-03.jpg']) {
    expect(await probe(join(output, name))).toMatchObject({ streams: [{ codec_name: 'mjpeg', width: 1080, height: 1350 }] })
  }
  console.log(`Render artifacts: ${output}`)
}, 180_000)
