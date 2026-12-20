import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'
import { chromium, type Page } from 'playwright'
import {
  carouselSlideMarkup,
  carouselTemplateInput,
  reelSceneMarkup,
  reelTemplateInput,
  type CarouselTemplateInput,
  type ReelTemplateInput
} from './pilot-templates'

const runCommand = promisify(execFile)
const carouselViewport = { width: 1080, height: 1350 }
const reelViewport = { width: 1080, height: 1920 }
const fps = 24
const framesPerScene = fps * 2
const maxSlideBytes = 8_000_000

interface PilotOptions {
  ffmpegPath: string
  outputParent: string
  carousel: CarouselTemplateInput
  reel: ReelTemplateInput
}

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
    throw new Error('Template copy does not fit the output frame')
  }
}

async function renderCarousel(page: Page, directory: string, input: CarouselTemplateInput): Promise<string[]> {
  await page.setViewportSize(carouselViewport)
  const paths: string[] = []
  for (const [index, slide] of input.slides.entries()) {
    await setTemplate(page, carouselSlideMarkup(input.topic, slide, index, input.slides.length), '.progress')
    const path = join(directory, `slide-${String(index + 1).padStart(2, '0')}.jpg`)
    const jpeg = await page.screenshot({ type: 'jpeg', quality: 90, timeout: 10_000 })
    if (jpeg.length > maxSlideBytes) throw new Error('Carousel slide exceeds the JPEG size limit')
    await writeFile(path, jpeg, { flag: 'wx' })
    paths.push(path)
  }
  return paths
}

async function renderReel(page: Page, directory: string, input: ReelTemplateInput, ffmpeg: string) {
  await page.setViewportSize(reelViewport)
  const frames = await mkdtemp(join(directory, 'frames-'))
  const poster = join(directory, 'reel-preview.jpg')
  const video = join(directory, 'reel.mp4')
  try {
    for (const [index, scene] of input.scenes.entries()) {
      await setTemplate(page, reelSceneMarkup(input.topic, scene, index, input.scenes.length), '.meter')
      const meter = page.locator('.fill')
      for (let frame = 0; frame < framesPerScene; frame++) {
        const number = index * framesPerScene + frame
        const progress = (number + 1) / (input.scenes.length * framesPerScene)
        await meter.evaluate((element, value) => element.setAttribute('style', `transform: scaleX(${value})`), progress)
        const path = join(frames, `${String(number).padStart(4, '0')}.png`)
        await page.screenshot({ path, timeout: 10_000 })
        if (number === framesPerScene - 1) await page.screenshot({ path: poster, quality: 90, timeout: 10_000 })
      }
    }
    await runCommand(ffmpeg, [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-n', '-protocol_whitelist', 'file',
      '-framerate', String(fps), '-start_number', '0', '-i', join(frames, '%04d.png'),
      '-map_metadata', '-1', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video
    ], { windowsHide: true, timeout: 60_000 })
    return { video, poster }
  } finally {
    await rm(frames, { recursive: true, force: true })
  }
}

/** Local prototype with built-in, text-only templates. It is exercised with synthetic fixtures. */
export async function renderLocalPilot(options: PilotOptions) {
  if (!isAbsolute(options.ffmpegPath)) throw new Error('Set an absolute path to the local FFmpeg binary')
  const carousel = carouselTemplateInput.parse(options.carousel)
  const reel = reelTemplateInput.parse(options.reel)
  await mkdir(options.outputParent, { recursive: true })
  const directory = await mkdtemp(join(options.outputParent, 'render-'))
  try {
    const browser = await chromium.launch({ chromiumSandbox: true })
    try {
      const context = await browser.newContext({ deviceScaleFactor: 1, offline: true, serviceWorkers: 'block' })
      await context.route('**/*', (route) => route.abort())
      const page = await context.newPage()
      const slides = await renderCarousel(page, directory, carousel)
      const { video, poster } = await renderReel(page, directory, reel, options.ffmpegPath)
      return { directory, slides, video, poster }
    } finally {
      await browser.close()
    }
  } catch (error) {
    await rm(directory, { recursive: true, force: true })
    throw error
  }
}
