import { describe, expect, it } from 'vitest'
import { scoreHooks, type HookScore } from './hook-score'

// Expected values are derived by hand from hookscore.py at d03c56b.
const score = (hook: string): HookScore => scoreHooks({ hooks: [hook] }).results[0]!

describe('scoreHooks', () => {
  it('scores the upstream usage example', () => {
    expect(score('I lost $18,000 on one missing contract.')).toEqual({
      hook: 'I lost $18,000 on one missing contract.',
      score: 81.4,
      verdict: 'strong',
      weakest: 'address',
      flags: [],
      checks: {
        length: { score: 100, words: 7, characters: 39, seconds: 2.5 },
        specificity: { score: 75, count: 1, markers: ['$18,000'] },
        stakes: { score: 100, markers: ['lost'], price: true },
        frontload: { score: 100, payload: 2, weakOpener: null },
        address: { score: 70, reason: 'firstPerson' }
      }
    })
  })

  it('never treats a name as the payload word, as upstream', () => {
    const result = score('The book Sarah wrote changed everything')
    expect(result.checks.specificity).toEqual({ score: 75, count: 1, markers: ['Sarah'] })
    expect(result.checks.frontload).toEqual({ score: 30, payload: null, weakOpener: null })
    expect(result).toMatchObject({ score: 39.2, verdict: 'weak', weakest: 'stakes', checks: { address: { score: 35, reason: 'thirdPerson' } } })
  })

  it('matches weak openers by prefix, as upstream', () => {
    expect(score('Someone paid $500 for this mistake').checks.frontload).toEqual({ score: 70, payload: 2, weakOpener: 'so' })
    expect(score('Your first 30 reels are supposed to flop.').checks.frontload).toEqual({ score: 70, payload: 2, weakOpener: 'yo' })
  })

  it('counts units and spoken numbers', () => {
    expect(score('We cut 40 hours to 4 minutes and saved twenty grand').checks.specificity)
      .toEqual({ score: 100, count: 4, markers: ['40 hours', '4 minutes', 'twenty', 'grand'] })
  })

  it('flags dealbreakers and floors the score', () => {
    expect(score("Hey guys, in this video I'll show you how 🔥 #reels")).toMatchObject({
      score: 0,
      verdict: 'weak',
      weakest: 'frontload',
      flags: ['preamble', 'greeting', 'hashtag', 'emoji'],
      checks: { length: { words: 10, characters: 50 }, frontload: { score: 0, weakOpener: 'hey' }, address: { reason: 'viewer' } }
    })
    expect(score("Don't scroll, this matters").flags).toEqual(['stopScrolling'])
  })

  it('keeps Unicode word boundaries like Python', () => {
    expect(score('Ecco la Città di Milano').checks.specificity).toEqual({ score: 75, count: 1, markers: ['Milano'] })
    expect(score('Caffè2 e 3 ore').checks.specificity).toEqual({ score: 75, count: 1, markers: ['3'] })
  })

  it('keeps input order and validates input', () => {
    expect(scoreHooks({ hooks: ['  Second hook here  ', 'First'] }).results.map(({ hook }) => hook)).toEqual(['Second hook here', 'First'])
    expect(() => scoreHooks({ hooks: [] })).toThrow()
    expect(() => scoreHooks({ hooks: ['   '] })).toThrow()
    expect(() => scoreHooks({ hooks: Array.from({ length: 11 }, () => 'hook') })).toThrow()
    expect(() => scoreHooks({ hooks: ['x'.repeat(501)] })).toThrow()
  })
})
