import { expect, it } from 'vitest'
import { lintCaption, type CaptionFinding } from './caption-lint'

const ready = 'Proposals took me 5 hours. Now 20 minutes.\n\nHere is the template we use for client proposals.\n\n' +
  'Comment CONTRACT and I will send it.\n\n#proposals #freelance'
const byCheck = (findings: CaptionFinding[]): Record<string, CaptionFinding> =>
  Object.fromEntries(findings.map((finding) => [finding.check, finding]))

it('passes a caption with a concrete first line, one ask and tags below the fold', () => {
  const result = lintCaption({ caption: ready })
  const checks = byCheck(result.findings)
  expect(result.verdict).toBe('ready')
  expect(result.truncated).toBe(true)
  expect(result.hashtags).toEqual(['#proposals', '#freelance'])
  expect(checks['firstLine']).toEqual({ check: 'firstLine', status: 'pass', reason: 'fits', characters: 42 })
  expect(checks['concreteHook']).toEqual({ check: 'concreteHook', status: 'pass', count: 3 })
  expect(checks['tagPlacement']).toEqual({ check: 'tagPlacement', status: 'pass', reason: 'belowFold' })
  expect(checks['oneAsk']).toEqual({ check: 'oneAsk', status: 'pass', asks: ['keyword'] })
  expect(checks['searchTerms']).toBeUndefined()
})

it('reports search terms that are missing or outside the visible window', () => {
  const result = lintCaption({ caption: ready, keywords: [' client proposals ', 'agency pricing'] })
  expect(byCheck(result.findings)['searchTerms']).toEqual({
    check: 'searchTerms', status: 'warn', found: ['client proposals'], missing: ['agency pricing'], visible: 1
  })
  expect(result.verdict).toBe('review')
})

it('fails a caption that opens on a hashtag wall with a dead link', () => {
  const result = lintCaption({ caption: '#fyp #viral #love #reels #explore #trending check https://example.test/x 🔥🔥🔥🔥' })
  const checks = byCheck(result.findings)
  expect(result.verdict).toBe('fix')
  expect(checks['firstLine']).toMatchObject({ status: 'fail', reason: 'opensOnTag' })
  expect(checks['hashtags']).toMatchObject({ status: 'fail', reason: 'overLimit' })
  expect(checks['hashtags']).toHaveProperty('generic', ['#fyp', '#viral', '#love', '#reels', '#explore', '#trending'])
  expect(checks['tagPlacement']).toMatchObject({ status: 'warn', reason: 'visible' })
  expect(checks['links']).toEqual({ check: 'links', status: 'warn', count: 1 })
  expect(checks['oneAsk']).toEqual({ check: 'oneAsk', status: 'warn', asks: [] })
  expect(checks['emoji']).toEqual({ check: 'emoji', status: 'warn', count: 4, per100: 5.2 })
})

it('counts code points and keeps accented words whole, like the Python original', () => {
  const result = lintCaption({ caption: 'Ecco la Città di Milano 🔥' })
  expect(result.characters).toBe(25)
  expect(byCheck(result.findings)['concreteHook']).toEqual({ check: 'concreteHook', status: 'pass', count: 1 })
  const heart = lintCaption({ caption: 'Ciao ❤️' })
  expect(heart.characters).toBe(7)
  expect(byCheck(heart.findings)['emoji']).toMatchObject({ count: 2 })
})

it('flags several asks, a blank caption and a first line past the cut', () => {
  expect(byCheck(lintCaption({ caption: 'Save this and tell me which one you pick' }).findings)['oneAsk'])
    .toEqual({ check: 'oneAsk', status: 'warn', asks: ['save', 'question'] })
  expect(byCheck(lintCaption({ caption: '   ' }).findings)['firstLine']).toMatchObject({ status: 'fail', reason: 'blank' })
  expect(byCheck(lintCaption({ caption: 'a'.repeat(130) }).findings)['firstLine']).toMatchObject({ status: 'warn', reason: 'cut', characters: 130 })
})

it('rejects input outside the typed contract', () => {
  expect(() => lintCaption({ caption: 'x'.repeat(2201) })).toThrow()
  expect(() => lintCaption({ caption: 'ok', keywords: Array.from({ length: 11 }, (_, index) => `term ${index}`) })).toThrow()
})
