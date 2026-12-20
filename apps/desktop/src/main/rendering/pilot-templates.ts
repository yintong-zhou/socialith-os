import { z } from 'zod'

const headline = z.string().trim().min(1).max(64)
const panel = z.strictObject({ headline, body: z.string().trim().min(1).max(160) })

export const carouselTemplateInput = z.strictObject({
  topic: z.string().trim().min(1).max(32),
  slides: z.array(panel).min(2).max(8)
})

export const reelTemplateInput = z.strictObject({
  topic: z.string().trim().min(1).max(32),
  scenes: z.array(panel).min(2).max(4)
})

export type CarouselTemplateInput = z.infer<typeof carouselTemplateInput>
export type ReelTemplateInput = z.infer<typeof reelTemplateInput>

function escapeText(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

const sharedCss = `
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; overflow: hidden; }
  body { font-family: Arial, sans-serif; }
  h1, p { margin: 0; overflow-wrap: anywhere; }
  main { width: 100%; height: 100%; }
  header {
    display: flex; justify-content: space-between; align-items: flex-start; gap: 48px;
    font: 700 27px/1.2 Arial, sans-serif; letter-spacing: .15em; text-transform: uppercase;
  }
  header span { overflow-wrap: anywhere; }
  header span:last-child { white-space: nowrap; }
`

function templateDocument(css: string, markup: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <style>${sharedCss}${css}</style></head><body>${markup}</body></html>`
}

export function carouselSlideMarkup(topic: string, slide: CarouselTemplateInput['slides'][number], index: number, total: number): string {
  return templateDocument(`
    main {
      display: grid; grid-template-rows: auto 1fr auto; gap: 72px; padding: 82px 85px;
      background: ${index % 2 === 0 ? '#efe8d8' : '#f6edce'}; color: #242d23;
    }
    header { border-top: 3px solid currentColor; padding-top: 22px; }
    article { align-self: center; display: grid; gap: 40px; }
    h1 { font: 700 96px/.99 Georgia, serif; letter-spacing: -.055em; }
    p { font: 400 44px/1.26 Arial, sans-serif; max-width: 760px; }
    .progress { display: grid; grid-template-columns: repeat(${total}, 1fr); gap: 12px; }
    .progress span { height: 12px; background: #d3cfbd; }
    .progress .current { background: #38744c; }
  `, `<main><header><span>${escapeText(topic)}</span><span>${index + 1} / ${total}</span></header>
    <article><h1>${escapeText(slide.headline)}</h1><p>${escapeText(slide.body)}</p></article>
    <div class="progress" aria-hidden="true">${Array.from({ length: total }, (_, step) =>
      step === index ? '<span class="current"></span>' : '<span></span>').join('')}</div></main>`)
}

export function reelSceneMarkup(topic: string, scene: ReelTemplateInput['scenes'][number], index: number, total: number): string {
  return templateDocument(`
    main {
      position: relative; display: grid; grid-template-rows: auto 1fr auto; padding: 170px 84px 220px;
      color: #f3edda; background: #15291f;
    }
    header { color: #d2e991; border-top: 3px solid currentColor; padding-top: 24px; }
    article { position: relative; align-self: center; display: grid; gap: 42px; }
    h1 { font: 700 111px/.99 Georgia, serif; letter-spacing: -.055em; }
    p { max-width: 770px; font-size: 45px; line-height: 1.24; }
    .meter { position: relative; background: #456251; height: 14px; }
    .fill { height: 100%; transform: scaleX(0); transform-origin: left center; background: #d2e991; }
    .disc { position: absolute; right: 84px; top: 370px; width: 365px; height: 365px;
      border: 2px solid #799b72; border-radius: 50%; opacity: .44; }
  `, `<main><div class="disc" aria-hidden="true"></div>
    <header><span>${escapeText(topic)}</span><span>${index + 1} / ${total}</span></header>
    <article><h1>${escapeText(scene.headline)}</h1><p>${escapeText(scene.body)}</p></article>
    <div class="meter" aria-hidden="true"><div class="fill"></div></div></main>`)
}
