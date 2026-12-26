import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'
import type { Browser, Page } from 'playwright'
import type { ReportStep } from '../../shared/activity'
import { DEFAULT_RENDER_TEMPLATE, studioRenderInput, type StudioRenderInput } from '../../shared/studio-render'
import { checkBackgroundDimensions, markJpeg, rasterizeBackground, type BackgroundImage } from './background'
import { carouselSlideMarkup, reelSceneMarkup, sceneSeconds } from './pilot-templates'

const runCommand = promisify(execFile)
const carouselViewport = { width: 1080, height: 1350 }
const reelViewport = { width: 1080, height: 1920 }
const fps = 24
const framesPerScene = fps * sceneSeconds
/** Much longer than a Reel needs here, about 20 seconds, to leave room for slower computers. */
const renderTimeoutMs = 135_000
const maxSlideBytes = 8_000_000

interface PilotOptions {
  ffmpegPath?: string
  outputParent: string
  input: StudioRenderInput
  background?: BackgroundImage
  report?: ReportStep
  signal?: AbortSignal
}

type RenderBackground = { dataUrl: string; fingerprint: string }
export class TemplateLayoutError extends Error {}
export class BrowserUnavailableError extends Error {}

/** Stops the CSS animations of the page at one moment. */
async function seek(page: Page, seconds: number): Promise<void> {
  await page.evaluate((time) => {
    // Playwright runs this callback in Chromium. The main process uses Node's type libraries.
    const { document } = globalThis as unknown as { document: { getAnimations(): { pause(): void; currentTime: number }[] } }
    for (const animation of document.getAnimations()) {
      animation.pause()
      animation.currentTime = time
    }
  }, seconds * 1000)
}

async function setTemplate(page: Page, html: string, bottomSelector: string): Promise<void> {
  await page.setContent(html, { waitUntil: 'load' })
  await seek(page, sceneSeconds)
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

async function renderCarousel(
  page: Page, directory: string, { template = DEFAULT_RENDER_TEMPLATE, topic, panels }: StudioRenderInput,
  signal: AbortSignal, background?: RenderBackground, report?: ReportStep
): Promise<string[]> {
  await page.setViewportSize(carouselViewport)
  const paths: string[] = []
  report?.('rendering', { done: 0, total: panels.length })
  for (const [index, slide] of panels.entries()) {
    signal.throwIfAborted()
    await setTemplate(page, carouselSlideMarkup(template, topic, slide, index, panels.length, background?.dataUrl), '.progress')
    const path = join(directory, `slide-${String(index + 1).padStart(2, '0')}.jpg`)
    const screenshot = await page.screenshot({ type: 'jpeg', quality: 90, timeout: 10_000 })
    const jpeg = background ? markJpeg(screenshot, background.fingerprint) : screenshot
    if (jpeg.length > maxSlideBytes) throw new Error('Carousel slide exceeds the JPEG size limit')
    await writeFile(path, jpeg, { flag: 'wx' })
    paths.push(path)
    signal.throwIfAborted()
    report?.('rendering', { done: index + 1, total: panels.length })
  }
  return paths
}

async function renderReel(
  page: Page, directory: string, { template = DEFAULT_RENDER_TEMPLATE, topic, panels }: StudioRenderInput,
  ffmpeg: string, signal: AbortSignal, background?: RenderBackground, report?: ReportStep
) {
  await page.setViewportSize(reelViewport)
  const frames = await mkdtemp(join(directory, 'frames-'))
  const video = join(directory, 'reel.mp4')
  try {
    const total = panels.length * framesPerScene
    report?.('rendering', { done: 0, total })
    for (const [index, scene] of panels.entries()) {
      await setTemplate(page, reelSceneMarkup(template, topic, scene, index, panels.length, background?.dataUrl), '.meter')
      for (let frame = 0; frame < framesPerScene; frame++) {
        signal.throwIfAborted()
        const number = index * framesPerScene + frame
        await seek(page, (frame + 1) / fps)
        const path = join(frames, `${String(number).padStart(4, '0')}.jpg`)
        await page.screenshot({ path, type: 'jpeg', quality: 95, timeout: 10_000 })
        signal.throwIfAborted()
        report?.('rendering', { done: number + 1, total })
      }
    }
    report?.('encoding')
    signal.throwIfAborted()
    await runCommand(ffmpeg, [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-n', '-protocol_whitelist', 'file',
      '-framerate', String(fps), '-start_number', '0', '-i', join(frames, '%04d.jpg'),
      // JPEG frames are full range BT.601. Players read untagged HD video as BT.709, so convert and say so.
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
      '-map_metadata', '-1', ...(background ? ['-metadata', `comment=${background.fingerprint}`] : []),
      '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart', video
    ], { cwd: directory, windowsHide: true, timeout: 60_000, signal })
    return video
  } finally {
    await rm(frames, { recursive: true, force: true })
  }
}

/** Playwright's launch takes no signal: a cancel stops the wait, and closes the browser if it still arrives. */
function launchBrowser(signal: AbortSignal | undefined): Promise<Browser> {
  const launching = import('playwright').then(({ chromium }) => chromium.launch({ chromiumSandbox: true, timeout: 15_000 }))
    .catch((error: unknown) => { throw new BrowserUnavailableError('Could not launch the local Chromium browser', { cause: error }) })
  return new Promise((resolve, reject) => {
    const abort = () => {
      reject(signal?.reason)
      void launching.then((browser) => browser.close()).catch(() => undefined)
    }
    signal?.addEventListener('abort', abort, { once: true })
    void launching.then(resolve, reject).finally(() => signal?.removeEventListener('abort', abort))
  })
}

/** Returns the owned staging directory and ordered media paths after the render succeeds. */
export async function renderLocalMedia({ input, outputParent, ffmpegPath, background, report, signal: cancellation }: PilotOptions) {
  cancellation?.throwIfAborted()
  const request = studioRenderInput.parse(input)
  if (Boolean(request.background) !== Boolean(background)) throw new Error('Background input must be verified before rendering')
  if (background) checkBackgroundDimensions(background)
  if (request.format === 'reel' && (!ffmpegPath || !isAbsolute(ffmpegPath))) throw new Error('Set an absolute path to FFmpeg')
  await mkdir(outputParent, { recursive: true })
  const directory = await mkdtemp(join(outputParent, 'render-'))
  try {
    const browser = await launchBrowser(cancellation)
    const signal = AbortSignal.any([AbortSignal.timeout(renderTimeoutMs), ...(cancellation ? [cancellation] : [])])
    const abort = () => { void browser.close().catch(() => undefined) }
    signal.addEventListener('abort', abort, { once: true })
    try {
      signal.throwIfAborted()
      const context = await browser.newContext({ deviceScaleFactor: 1, offline: true, serviceWorkers: 'block' })
      await context.route('**/*', (route) => route.abort())
      const { width, height } = request.format === 'carousel' ? carouselViewport : reelViewport
      let renderedBackground: RenderBackground | undefined
      if (background) {
        report?.('background')
        signal.throwIfAborted()
        const decodingPage = await context.newPage()
        try {
          renderedBackground = { dataUrl: await rasterizeBackground(decodingPage, background, width, height), fingerprint: background.fingerprint }
        } finally {
          await decodingPage.close()
        }
      }
      const page = await context.newPage()
      const files = request.format === 'carousel'
        ? await renderCarousel(page, directory, request, signal, renderedBackground, report)
        : [await renderReel(page, directory, request, ffmpegPath ?? '', signal, renderedBackground, report)]
      signal.throwIfAborted()
      return { directory, files }
    } finally {
      signal.removeEventListener('abort', abort)
      await browser.close()
    }
  } catch (error) {
    await rm(directory, { recursive: true, force: true })
    throw error
  }
}
