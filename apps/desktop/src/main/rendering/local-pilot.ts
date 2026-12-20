import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'
import type { Page } from 'playwright'
import { studioRenderInput, type StudioRenderInput } from '../../shared/studio-render'
import { carouselSlideMarkup, reelSceneMarkup } from './pilot-templates'

const runCommand = promisify(execFile)
const carouselViewport = { width: 1080, height: 1350 }
const reelViewport = { width: 1080, height: 1920 }
const fps = 24
const framesPerScene = fps * 2
const maxSlideBytes = 8_000_000

interface PilotOptions {
  ffmpegPath?: string
  outputParent: string
  input: StudioRenderInput
}

export class TemplateLayoutError extends Error {}
export class BrowserUnavailableError extends Error {}

async function setTemplate(page: Page, html: string, bottomSelector: string): Promise<void> {
  await page.setContent(html, { waitUntil: 'load' })
  const [header, article, footer] = await Promise.all([
    page.locator('header').boundingBox(),
    page.locator('article').boundingBox(),
    page.locator(bottomSelector).boundingBox()
  ])
  const viewport = page.viewportSize()
  if (!header || !article || !footer || !viewport || header.y + header.height > article.y ||
      article.y + article.height > footer.y || footer.y + footer.height > viewport.height) {
    throw new TemplateLayoutError('Template copy does not fit the output frame')
  }
}

async function renderCarousel(page: Page, directory: string, { topic, panels }: StudioRenderInput): Promise<string[]> {
  await page.setViewportSize(carouselViewport)
  const paths: string[] = []
  for (const [index, slide] of panels.entries()) {
    await setTemplate(page, carouselSlideMarkup(topic, slide, index, panels.length), '.progress')
    const path = join(directory, `slide-${String(index + 1).padStart(2, '0')}.jpg`)
    const jpeg = await page.screenshot({ type: 'jpeg', quality: 90, timeout: 10_000 })
    if (jpeg.length > maxSlideBytes) throw new Error('Carousel slide exceeds the JPEG size limit')
    await writeFile(path, jpeg, { flag: 'wx' })
    paths.push(path)
  }
  return paths
}

async function renderReel(page: Page, directory: string, { topic, panels }: StudioRenderInput, ffmpeg: string, signal: AbortSignal) {
  await page.setViewportSize(reelViewport)
  const frames = await mkdtemp(join(directory, 'frames-'))
  const video = join(directory, 'reel.mp4')
  try {
    for (const [index, scene] of panels.entries()) {
      await setTemplate(page, reelSceneMarkup(topic, scene, index, panels.length), '.meter')
      const meter = page.locator('.fill')
      for (let frame = 0; frame < framesPerScene; frame++) {
        const number = index * framesPerScene + frame
        const progress = (number + 1) / (panels.length * framesPerScene)
        await meter.evaluate((element, value) => element.setAttribute('style', `transform: scaleX(${value})`), progress)
        const path = join(frames, `${String(number).padStart(4, '0')}.png`)
        await page.screenshot({ path, timeout: 10_000 })
      }
    }
    await runCommand(ffmpeg, [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-n', '-protocol_whitelist', 'file',
      '-framerate', String(fps), '-start_number', '0', '-i', join(frames, '%04d.png'),
      '-map_metadata', '-1', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video
    ], { cwd: directory, windowsHide: true, timeout: 60_000, signal })
    return video
  } finally {
    await rm(frames, { recursive: true, force: true })
  }
}

async function launchBrowser() {
  try {
    const { chromium } = await import('playwright')
    return await chromium.launch({ chromiumSandbox: true, timeout: 15_000 })
  } catch (error) {
    throw new BrowserUnavailableError('Could not launch the local Chromium browser', { cause: error })
  }
}

/** Returns the owned staging directory and ordered media paths after the render succeeds. */
export async function renderLocalMedia({ input, outputParent, ffmpegPath }: PilotOptions) {
  const request = studioRenderInput.parse(input)
  if (request.format === 'reel' && (!ffmpegPath || !isAbsolute(ffmpegPath))) throw new Error('Set an absolute path to FFmpeg')
  await mkdir(outputParent, { recursive: true })
  const directory = await mkdtemp(join(outputParent, 'render-'))
  try {
    const browser = await launchBrowser()
    const signal = AbortSignal.timeout(90_000)
    const abort = () => { void browser.close().catch(() => undefined) }
    signal.addEventListener('abort', abort, { once: true })
    try {
      const context = await browser.newContext({ deviceScaleFactor: 1, offline: true, serviceWorkers: 'block' })
      await context.route('**/*', (route) => route.abort())
      const page = await context.newPage()
      if (request.format === 'carousel') return { directory, files: await renderCarousel(page, directory, request) }
      const video = await renderReel(page, directory, request, ffmpegPath!, signal)
      return { directory, files: [video] }
    } finally {
      signal.removeEventListener('abort', abort)
      await browser.close()
    }
  } catch (error) {
    await rm(directory, { recursive: true, force: true })
    throw error
  }
}
