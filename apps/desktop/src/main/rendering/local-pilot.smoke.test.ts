import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect, it, vi } from 'vitest'
import type { ReportStep } from '../../shared/activity'
import { RENDER_TEMPLATES, studioRenderInput, type RenderTemplate, type StudioRenderInput } from '../../shared/studio-render'
import { createDraft, ensureWorkspace, getDraftVersion, reviseDraft } from '../services/drafts'
import { decideEditorialReview, exportApprovedPackage, readEditorialDetail, submitEditorialReview } from '../services/editorial'
import { importStudioAsset, inspectMedia, readStudioPreview } from '../services/studio-media'
import { createStudioRenderer } from '../services/studio-render'
import { openStore } from '../storage/store'
import { renderLocalMedia } from './local-pilot'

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
    '-show_entries', 'stream=codec_name,codec_type,width,height,pix_fmt,color_range,color_space,avg_frame_rate,nb_frames,duration:format_tags=comment',
    '-of', 'json', path
  ], { windowsHide: true, timeout: 10_000 })
  return JSON.parse(stdout) as unknown
}

async function renderAndVerifyEditorialExport(format: StudioRenderInput['format'], template: RenderTemplate, output: string) {
  const root = await mkdtemp(join(tmpdir(), 'socialith-render-qa-'))
  const store = openStore(join(root, 'data'), join(import.meta.dirname, '../../../drizzle'))
  try {
    const workspaceId = ensureWorkspace(store, 'Synthetic render QA').id
    const otherWorkspaceId = ensureWorkspace(store, 'Second synthetic workspace').id
    const render = createStudioRenderer(store, ffmpegPath)
    const input = { format, template, topic, panels }
    const report = vi.fn<ReportStep>()
    const pending = render(workspaceId, input, report)
    await expect(render(workspaceId, input)).rejects.toMatchObject({ code: 'renderBusy' })
    const assets = await pending
    const total = format === 'reel' ? panels.length * 72 : panels.length
    expect(report.mock.calls.filter(([step]) => step === 'rendering'))
      .toEqual(Array.from({ length: total + 1 }, (_, done) => ['rendering', { done, total }]))
    expect(report.mock.calls.at(-1)).toEqual(['saving'])
    expect(assets).toHaveLength(format === 'reel' ? 1 : 3)
    const previews = []
    for (const asset of assets) {
      expect(asset.origin).toBe('generated')
      const preview = await readStudioPreview(store, workspaceId, asset.id)
      expect(preview.mime).toBe(asset.mime)
      const path = join(output, asset.originalName!)
      await writeFile(path, preview.bytes, { flag: 'wx' })
      previews.push(path)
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
    return previews
  } finally {
    store.close()
    await rm(root, { recursive: true, force: true })
  }
}

// Chromium alone can verify real slide progress when the optional FFmpeg tools are absent.
it.skipIf(process.env['SOCIALITH_PILOT_CHROMIUM'] !== '1')('reports real carousel slide progress with local Chromium', async () => {
  const root = await mkdtemp(join(tmpdir(), 'socialith-render-progress-'))
  try {
    const report = vi.fn<ReportStep>()
    const result = await renderLocalMedia({ input: { format: 'carousel', topic, panels }, outputParent: root, report })
    expect(result.files).toHaveLength(panels.length)
    expect(report.mock.calls).toEqual(Array.from({ length: panels.length + 1 }, (_, done) => ['rendering', { done, total: panels.length }]))
    for (const path of result.files) expect((await inspectMedia(path)).mime).toBe('image/jpeg')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}, 120_000)

it.skipIf(ffmpegPath === undefined && ffprobePath === undefined)('renders, previews and exports every Reel and carousel template locally', async () => {
  if (!ffmpegPath || !ffprobePath || !isAbsolute(ffprobePath)) throw new Error('Provide absolute FFmpeg and ffprobe paths')
  await mkdir(outputParent, { recursive: true })
  const output = await mkdtemp(join(outputParent, 'render-'))
  const distinctFrames = { reel: new Set<string>(), carousel: new Set<string>() }
  for (const template of RENDER_TEMPLATES) {
    const directory = join(output, template)
    await mkdir(directory)
    const [reel] = await renderAndVerifyEditorialExport('reel', template, directory)
    expect(await probe(reel!)).toMatchObject({ streams: [{
      codec_type: 'video', codec_name: 'h264', width: 1080, height: 1920, pix_fmt: 'yuv420p',
      color_range: 'tv', color_space: 'bt709', avg_frame_rate: '24/1', nb_frames: '216', duration: '9.000000'
    }] })
    const { stdout } = await runCommand(ffmpegPath, [
      '-v', 'error', '-xerror', '-nostdin', '-protocol_whitelist', 'file', '-i', reel!,
      '-map', '0:v:0', '-f', 'framehash', '-'
    ], { windowsHide: true, timeout: 30_000 })
    const frames = stdout.split(/\r?\n/).filter((line) => /^\d/.test(line))
    expect(frames).toHaveLength(216)
    distinctFrames.reel.add(frames[0]!)
    // Without the meter: the second scene moves, while the first shows its headline from the first frame.
    const { stdout: pixels } = await runCommand(ffmpegPath, [
      '-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-i', reel!, '-fps_mode', 'passthrough',
      '-vf', "select='eq(n,0)+eq(n,71)+eq(n,73)+eq(n,143)',crop=1080:1500:0:0,scale=54:75,format=gray", '-f', 'rawvideo', '-'
    ], { windowsHide: true, timeout: 30_000, encoding: 'buffer' })
    const [opening, readable, entering, settled] = [0, 1, 2, 3].map((frame) => pixels.subarray(frame * 4050, (frame + 1) * 4050))
    const difference = (one: Buffer, other: Buffer) => one.reduce((sum, value, at) => sum + Math.abs(value - other[at]!), 0) / one.length
    expect(difference(entering!, settled!)).toBeGreaterThan(1)
    expect(difference(opening!, readable!)).toBeLessThan(difference(entering!, settled!))
    const slides = await renderAndVerifyEditorialExport('carousel', template, directory)
    for (const slide of slides) {
      expect(await probe(slide)).toMatchObject({ streams: [{ codec_name: 'mjpeg', width: 1080, height: 1350 }] })
    }
    distinctFrames.carousel.add(createHash('sha256').update(await readFile(slides[0]!)).digest('hex'))
  }
  expect(distinctFrames.reel.size).toBe(5)
  expect(distinctFrames.carousel.size).toBe(5)
  console.log(`Render artifacts: ${output}`)
}, 480_000)

it.skipIf(ffmpegPath === undefined && ffprobePath === undefined)('keeps each scene in step with its piece of the voice', async () => {
  const root = await mkdtemp(join(tmpdir(), 'socialith-render-voice-'))
  try {
    // One tone per scene. The first lasts two seconds, less than a scene may.
    const recording = join(root, 'tones.mp3')
    await runCommand(ffmpegPath!, [
      '-v', 'error', '-nostdin', ...[[440, 2], [880, 4.5], [1320, 3.5]].flatMap(([tone, seconds]) => ['-f', 'lavfi', '-i', `sine=f=${tone}:d=${seconds}`]),
      '-filter_complex', '[0][1][2]concat=n=3:v=0:a=1', '-c:a', 'libmp3lame', recording
    ], { windowsHide: true, timeout: 15_000 })
    const { files } = await renderLocalMedia({
      input: { format: 'reel', topic, panels }, outputParent: root, ffmpegPath,
      voice: { mp3: await readFile(recording), segments: [{ start: 0, end: 2 }, { start: 2, end: 6.5 }, { start: 6.5, end: 10.4 }] }
    })
    // Scenes of 3, 4.5 and 3.9 seconds, the last rounded up to a whole frame: 72 + 108 + 94.
    expect(await probe(files[0]!)).toMatchObject({ streams: [
      { codec_type: 'video', codec_name: 'h264', nb_frames: '274', duration: '11.416667' }, { codec_type: 'audio', codec_name: 'aac', duration: '11.416667' }
    ] })
    const { stdout: pcm } = await runCommand(ffmpegPath!, [
      '-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-i', files[0]!, '-map', '0:a', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'
    ], { windowsHide: true, timeout: 15_000, encoding: 'buffer', maxBuffer: 4_000_000 })
    /** Zero crossings of a twentieth of a second, as a frequency. Silence is 0. */
    const toneAt = (seconds: number) => {
      const samples = Array.from({ length: 800 }, (_, index) => pcm.readInt16LE((Math.round(seconds * 16_000) + index) * 2))
      if (samples.every((sample) => Math.abs(sample) < 200)) return 0
      return samples.filter((sample, index) => index > 0 && (sample >= 0) !== (samples[index - 1]! >= 0)).length * 10
    }
    for (const [seconds, tone] of [[.1, 440], [1.9, 440], [2.1, 0], [2.9, 0], [3.05, 880], [7.4, 880], [7.55, 1320], [10.9, 1320], [11.1, 0]] as const) {
      expect(Math.abs(toneAt(seconds) - tone), `tone at ${seconds} s`).toBeLessThanOrEqual(20)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}, 120_000)

it('requires a declaration and a reference for a licensed background', () => {
  const assetId = 'c2111d2c-a92f-4f66-8fcf-1223cb36519b'
  const input = { format: 'reel', topic, panels }
  expect(studioRenderInput.safeParse({ ...input, background: { assetId } }).success).toBe(false)
  expect(studioRenderInput.safeParse({
    ...input, background: { assetId, rights: { type: 'licensed', reference: '  ' } }
  }).success).toBe(false)
  expect(studioRenderInput.parse({ ...input, background: { assetId, rights: { type: 'owned' } } }).background)
    .toEqual({ assetId, rights: { type: 'owned' } })
})

async function imageFixture(directory: string, extension: 'png' | 'jpg', size = '640x480') {
  const path = join(directory, `synthetic-${size}.${extension}`)
  await runCommand(ffmpegPath!, [
    '-v', 'error', '-nostdin', '-f', 'lavfi', '-i', `color=c=cyan:s=${size}`,
    '-frames:v', '1', '-threads', '1', '-update', '1', path
  ], { windowsHide: true, timeout: 15_000 })
  return path
}

async function previewFrameHash(path: string) {
  const { stdout } = await runCommand(ffmpegPath!, [
    '-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-i', path,
    '-frames:v', '1', '-f', 'framehash', '-'
  ], { windowsHide: true, timeout: 15_000 })
  return stdout.split(/\r?\n/).find((line) => /^\d/.test(line))
}

it.skipIf(ffmpegPath === undefined && ffprobePath === undefined)('keeps verified background rights with the reviewed and exported revision', async () => {
  const root = await mkdtemp(join(tmpdir(), 'socialith-render-rights-'))
  const store = openStore(join(root, 'data'), join(import.meta.dirname, '../../../drizzle'))
  try {
    const workspaceId = ensureWorkspace(store, 'Synthetic licensed renders').id
    const otherWorkspaceId = ensureWorkspace(store, 'Other workspace').id
    const png = await importStudioAsset(store, workspaceId, await imageFixture(root, 'png'))
    const jpeg = await importStudioAsset(store, workspaceId, await imageFixture(root, 'jpg'))
    const render = createStudioRenderer(store, ffmpegPath)
    const rights = { type: 'licensed', reference: 'Synthetic license A' } as const
    const input = { format: 'carousel', topic, panels, background: { assetId: png.id, rights } } as const
    await expect(render(otherWorkspaceId, input)).rejects.toMatchObject({ code: 'assetMissing' })
    const oversized = await importStudioAsset(store, workspaceId, await imageFixture(root, 'jpg', '8194x32'))
    await expect(render(workspaceId, { ...input, background: { assetId: oversized.id, rights } }))
      .rejects.toMatchObject({ code: 'renderBackgroundTooLarge' })
    const media = await render(workspaceId, input)
    await expect(render(workspaceId, { ...input, background: { assetId: media[0]!.id, rights } }))
      .rejects.toMatchObject({ code: 'renderBackgroundInvalid' })
    const textOnly = await render(workspaceId, { ...input, background: undefined })
    const backgroundPreview = join(root, 'background-preview.jpg')
    const plainPreview = join(root, 'plain-preview.jpg')
    await writeFile(backgroundPreview, (await readStudioPreview(store, workspaceId, media[0]!.id)).bytes)
    await writeFile(plainPreview, (await readStudioPreview(store, workspaceId, textOnly[0]!.id)).bytes)
    const renderedHash = await previewFrameHash(backgroundPreview)
    expect(renderedHash).toBeDefined()
    expect(renderedHash).not.toBe(await previewFrameHash(plainPreview))
    const source = {
      sourceAssetId: png.id, sourceSha256: png.sha256, sourceName: png.originalName, rights
    }
    const assetIds = media.map(({ id }) => id)
    const draft = createDraft(store, workspaceId, { format: 'carousel', caption: 'Synthetic rights QA', assetIds })
    const before = Object.fromEntries(assetIds.map((id) => [id, source]))
    expect(draft.version.mediaProvenance).toEqual(before)
    const ref = { draftId: draft.id, versionId: draft.version.id }
    const submitted = await submitEditorialReview(store, workspaceId, ref, null)
    const review = { ...ref, reviewId: submitted.entry.review!.id }
    const exportRoot = join(root, 'export')
    await mkdir(exportRoot)
    const chooseDirectory = async () => exportRoot
    await expect(exportApprovedPackage(store, workspaceId, review, chooseDirectory)).rejects.toMatchObject({ code: 'approvalRequired' })
    await decideEditorialReview(store, workspaceId, review, 'approved', async ({ version }) => {
      expect(version.mediaProvenance).toEqual(before)
      return true
    })
    const exported = await exportApprovedPackage(store, workspaceId, review, chooseDirectory)
    const manifest = JSON.parse(await readFile(join(exportRoot, exported!.folder, 'manifest.json'), 'utf8')) as unknown
    expect(manifest).toMatchObject({ media: media.map(() => ({ backgroundProvenance: source })) })
    const newRights = { type: 'licensed', reference: 'Synthetic license B' } as const
    const newMedia = await render(workspaceId, { ...input, background: { assetId: png.id, rights: newRights } })
    expect(newMedia.every(({ id }) => !assetIds.includes(id))).toBe(true)
    const replacement = reviseDraft(store, workspaceId, { draftId: draft.id, assetIds: [newMedia[0]!.id, media[0]!.id] })
    expect(readEditorialDetail(store, workspaceId, draft.id).version.mediaProvenance).toEqual({
      [newMedia[0]!.id]: { ...source, rights: newRights }, [media[0]!.id]: source
    })
    expect(getDraftVersion(store, workspaceId, draft.id, ref.versionId).version.mediaProvenance).toEqual(before)
    expect(replacement.version.id).not.toBe(ref.versionId)
    await expect(exportApprovedPackage(store, workspaceId, review, chooseDirectory)).rejects.toMatchObject({ code: 'reviewChanged' })

    const [reel] = await render(workspaceId, { ...input, format: 'reel', background: { assetId: jpeg.id, rights: { type: 'owned' } } })
    const reelPreview = await readStudioPreview(store, workspaceId, reel!.id)
    const reelPath = join(root, 'background-reel.mp4')
    await writeFile(reelPath, reelPreview.bytes)
    expect(await probe(reelPath)).toMatchObject({
      streams: [{ codec_name: 'h264', width: 1080, height: 1920 }],
      format: { tags: { comment: expect.stringMatching(/^socialith-background-v1:[a-f0-9]{64}$/) } }
    })
    const reelDraft = createDraft(store, workspaceId, { format: 'reel', caption: 'Synthetic JPEG background', assetIds: [reel!.id] })
    expect(reelDraft.version.mediaProvenance?.[reel!.id]).toMatchObject({ sourceSha256: jpeg.sha256, rights: { type: 'owned' } })
  } finally {
    store.close()
    await rm(root, { recursive: true, force: true })
  }
}, 180_000)
