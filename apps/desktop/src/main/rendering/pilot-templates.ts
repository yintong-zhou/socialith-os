import type { RenderPanel, RenderTemplate } from '../../shared/studio-render'

/** Long enough to read a headline and a short line. The AI prompt (scenes.ts) and the hint of its panel say it too. */
export const sceneSeconds = 3

/** Where a scene sits in its Reel, in seconds. */
export type SceneTiming = { start: number; length: number; total: number }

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
  main:has(.background-image) { position: relative; isolation: isolate; }
  .background-image {
    position: absolute; inset: 0; width: 100%; height: 100%;
    z-index: -1; opacity: .25;
  }
`

function backgroundLayer(backgroundUrl?: string): string {
  return backgroundUrl ? `<img class="background-image" src="${backgroundUrl}" alt="">` : ''
}

const layoutCss: Record<RenderTemplate, string> = {
  editorial: '',
  checklist: `
    main { background: #e6eef7; color: #172f49; }
    main header { color: #23486c; }
    article {
      grid-template-columns: 90px minmax(0, 1fr);
      column-gap: 30px; row-gap: 28px;
      border-block: 3px solid #8da7bd; padding-block: 50px;
    }
    article::before {
      content: ''; width: 76px; height: 76px; margin-top: 5px;
      border: 4px solid #23486c; border-radius: 12px;
      background: linear-gradient(45deg, transparent 46%, #23486c 47% 65%, transparent 66%) 16px 31px / 19px 22px no-repeat,
        linear-gradient(-48deg, transparent 43%, #23486c 44% 58%, transparent 59%) 29px 20px / 30px 33px no-repeat;
    }
    h1 { font: 800 78px/1.04 Arial, sans-serif; letter-spacing: -.055em; }
    p { grid-column: 2; }
    .meter, .progress span { background: #b7c9da; }
    .fill, .progress .current { background: #23486c; }
  `,
  spotlight: `
    main { background: #251d39; color: #fff3e7; }
    main header { color: #f3bb93; }
    article { text-align: center; justify-items: center; gap: 34px; }
    article::before {
      content: ''; width: 130px; height: 130px; border: 3px solid #f3bb93;
      border-radius: 50%; box-shadow: inset 0 0 0 24px #251d39, inset 0 0 0 27px #f3bb93;
    }
    h1 { font: 800 96px/.98 Arial, sans-serif; letter-spacing: -.065em; }
    p { max-width: 685px; color: #f3d9cb; }
    .meter, .progress span { background: #564763; }
    .fill, .progress .current { background: #f3bb93; }
  `,
  split: `
    main { background: #e4e6d9; color: #272d22; }
    main header { color: #3e4c33; }
    article { gap: 0; border: 3px solid #313d2e; }
    h1 {
      padding: 46px; background: #313d2e; color: #f6f5e8;
      font: 700 85px/1.02 Georgia, serif; letter-spacing: -.045em;
    }
    p { padding: 42px 46px; max-width: none; background: #f6f5e8; }
    .meter, .progress span { background: #bac3ac; }
    .fill, .progress .current { background: #313d2e; }
  `,
  quote: `
    main { background: #f8eadd; color: #542b27; }
    main header { color: #753b32; }
    article { border-inline-start: 5px solid #a25449; padding-inline-start: 52px; gap: 26px; }
    article::before { content: '“'; justify-self: start; font: 700 116px/.65 Georgia, serif; color: #a25449; }
    h1 { font: italic 700 90px/1.04 Georgia, serif; letter-spacing: -.055em; }
    p { color: #663b34; }
    .meter, .progress span { background: #ddbeb2; }
    .fill, .progress .current { background: #a25449; }
  `
}

/**
 * Motion of one Reel scene. Main seeks it frame by frame, so every animation fills `both` ways.
 * The disc and the meter go on across the scenes. The first headline is the hook, and the still a player shows
 * before it starts: it is there from the first frame.
 */
function reelMotion(template: RenderTemplate, index: number, { start, length, total }: SceneTiming): string {
  const across = (from: number, to: number) => [start, start + length].map((time) => from + (to - from) * time / total)
  const [discStart, discEnd] = across(.7, 1.06)
  const [meterStart, meterEnd] = across(0, 1)
  return `
    @keyframes rise { from { opacity: 0; transform: translateY(48px); } }
    @keyframes wipe { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
    @keyframes pop { from { opacity: 0; transform: scale(.6); } }
    @keyframes disc { from { transform: scale(${discStart}); } to { transform: scale(${discEnd}); } }
    @keyframes meter { from { transform: scaleX(${meterStart}); } to { transform: scaleX(${meterEnd}); } }
    h1, p { animation: ${template === 'split' ? 'wipe' : 'rise'} .6s cubic-bezier(.2, .8, .2, 1) both; }
    p { animation-delay: .2s; }
    article::before { animation: pop .5s cubic-bezier(.2, .8, .2, 1) both; }
    .disc { animation: disc ${length}s linear both; }
    .fill { animation: meter ${length}s linear both; }
    ${index === 0 ? 'h1 { animation: none; }' : ''}
  `
}

function templateDocument(template: RenderTemplate, css: string, markup: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
    <style>${sharedCss}${css}${layoutCss[template]}</style></head><body>${markup}</body></html>`
}

export function carouselSlideMarkup(
  template: RenderTemplate, topic: string, slide: RenderPanel, index: number, total: number, backgroundUrl?: string
): string {
  return templateDocument(template, `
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
  `, `<main>${backgroundLayer(backgroundUrl)}<header><span>${escapeText(topic)}</span><span>${index + 1} / ${total}</span></header>
    <article><h1>${escapeText(slide.headline)}</h1><p>${escapeText(slide.body)}</p></article>
    <div class="progress" aria-hidden="true">${Array.from({ length: total }, (_, step) =>
      step === index ? '<span class="current"></span>' : '<span></span>').join('')}</div></main>`)
}

export function reelSceneMarkup(
  template: RenderTemplate, topic: string, scene: RenderPanel, index: number, total: number, timing: SceneTiming, backgroundUrl?: string
): string {
  return templateDocument(template, `
    main {
      position: relative; display: grid; grid-template-rows: auto 1fr auto; padding: 170px 84px 220px;
      color: #f3edda; background: #15291f;
    }
    header { color: #d2e991; border-top: 3px solid currentColor; padding-top: 24px; }
    article { position: relative; align-self: center; display: grid; gap: 42px; }
    h1 { font: 700 111px/.99 Georgia, serif; letter-spacing: -.055em; }
    p { max-width: 770px; font-size: 45px; line-height: 1.24; }
    .meter { position: relative; background: #456251; height: 14px; }
    .fill { height: 100%; transform-origin: left center; background: #d2e991; }
    .disc { position: absolute; right: 84px; top: 370px; width: 365px; height: 365px;
      border: 2px solid #799b72; border-radius: 50%; opacity: .44; }
    ${reelMotion(template, index, timing)}
  `, `<main>${backgroundLayer(backgroundUrl)}${template === 'editorial' ? '<div class="disc" aria-hidden="true"></div>' : ''}
    <header><span>${escapeText(topic)}</span><span>${index + 1} / ${total}</span></header>
    <article><h1>${escapeText(scene.headline)}</h1><p>${escapeText(scene.body)}</p></article>
    <div class="meter" aria-hidden="true"><div class="fill"></div></div></main>`)
}
