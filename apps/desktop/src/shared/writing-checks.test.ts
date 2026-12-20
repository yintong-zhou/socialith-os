import { describe, expect, it } from 'vitest'
import { pyRound } from './beat-sheet'
import { checkWriting } from './writing-checks'

const check = (text: string, id: string) => checkWriting({ text }).checks.find((item) => item.id === id)

describe('checkWriting', () => {
  it('scores a short text as too short on three checks, so it cannot be ready', () => {
    expect(checkWriting({ text: 'Hi there.' })).toEqual({
      checks: [
        { id: 'sentenceVariety', score: 50, tooShort: true, sentences: 0, variation: null },
        { id: 'specifics', score: 50, tooShort: true, words: 2, markers: null, per100: null },
        { id: 'stockPhrases', score: 100, tooShort: false, words: 2, hits: 0, per100: 0, found: [] },
        { id: 'typography', score: 100, invisible: 0, emDashes: 0, curlyQuotes: 0, ellipses: 0, hardSpaces: 0 },
        { id: 'voice', score: 50, tooShort: true, words: 2, contractions: null, pronouns: null, patterns: [], tells: 0, uniformBullets: false }
      ],
      overall: 62, // Mean 70 × 0.6 + lowest 50 × 0.4.
      verdict: 'review',
      weakest: 'sentenceVariety'
    })
  })

  it('scores a concrete, varied draft', () => {
    const text = 'I lost $18,000 in March. We fixed it. Our team at Acme now checks every contract twice before signing anything new. ' +
      'You don\'t need a lawyer for that. It\'s a habit.'
    // 30 words. Sentences of 5, 3, 13, 7 and 3 words: variation sqrt(13.76) / 6.2 = 0.598, score 78.8.
    // "$18,000" gives two number markers (upstream parity), plus March and Acme: 13.3 per 100 words.
    expect(checkWriting({ text })).toEqual({
      checks: [
        { id: 'sentenceVariety', score: 78.8, tooShort: false, sentences: 5, variation: 0.6 },
        { id: 'specifics', score: 100, tooShort: false, words: 30, markers: 4, per100: 13.3 },
        { id: 'stockPhrases', score: 100, tooShort: false, words: 30, hits: 0, per100: 0, found: [] },
        { id: 'typography', score: 100, invisible: 0, emDashes: 0, curlyQuotes: 0, ellipses: 0, hardSpaces: 0 },
        { id: 'voice', score: 100, tooShort: false, words: 30, contractions: 6.7, pronouns: 13.3, patterns: [], tells: 0, uniformBullets: false }
      ],
      overall: 89,
      verdict: 'ready',
      weakest: null
    })
  })

  it('keeps upstream quirks for names and apostrophes', () => {
    const filler = ' one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.'
    // A repeated name counts once. A name opening a later line is not a marker, like a sentence start.
    expect(check(`We met Acme and Acme again.\nBerlin is next${filler}`, 'specifics')).toMatchObject({ markers: 1 })
    // ASCII words only: "don’t" with a curly apostrophe is no contraction, and the apostrophe counts in typography.
    const text = `I really don’t know${filler}` // 25 words, counting "don" and "t".
    expect(check(text, 'voice')).toMatchObject({ contractions: 0 })
    expect(check(text, 'typography')).toMatchObject({ curlyQuotes: 1 })
  })

  it('counts each stock term on its own, as upstream does', () => {
    expect(check('Delve into the data and delve deeper.', 'stockPhrases')).toEqual({
      id: 'stockPhrases', score: 0, tooShort: false, words: 7, hits: 3, per100: 42.9, found: ['delve', 'delve into']
    })
    // Python's \b after "?" needs a word character next, so the phrase only counts mid-word.
    expect(check('What are your thoughts?', 'stockPhrases')).toMatchObject({ hits: 0 })
    expect(check('What are your thoughts?x', 'stockPhrases')).toMatchObject({ hits: 1 })
    // The list stays upstream's: terms the humanizer no longer swaps still count.
    expect(check('Our journey. Follow for more.', 'stockPhrases')).toMatchObject({ hits: 2, found: ['follow for more', 'journey'] })
  })

  it('counts typography outside emoji sequences', () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'
    expect(check(`Team ${family} wins`, 'typography')).toMatchObject({ score: 100, invisible: 0 })
    // 32 code points; weighted 1 × 4 + 1 × 2 + 2 + 1 = 9, 281 per 1,000.
    expect(check(`Family ${family} photo — “nice”… x\u200By`, 'typography')).toEqual({
      id: 'typography', score: 0, invisible: 1, emDashes: 1, curlyQuotes: 2, ellipses: 1, hardSpaces: 0
    })
    expect(check('hi\u{E0041} a\u00A0b', 'typography')).toMatchObject({ invisible: 1, hardSpaces: 1 })
  })

  it('scores voice with patterns and uniform bullets', () => {
    const text = '- one two three four five\n- six seven eight nine ten\n- red blue green gold pink\nWe ship it and you can see it here. Follow for more.'
    // 27 words, no contractions, 2 pronouns (7.4 per 100 words): 0 × 0.35 + 91.5 × 0.35 + (100 - 22) × 0.3 - 12.
    expect(check(text, 'voice')).toEqual({
      id: 'voice', score: 43.4, tooShort: false, words: 27, contractions: 0, pronouns: 7.4, patterns: ['followBait'], tells: 1, uniformBullets: true
    })
  })

  it('rounds like Python, with exact ties to even', () => {
    expect(pyRound(0.25, 1)).toBe(0.2)
    expect(pyRound(0.75, 1)).toBe(0.8)
    expect(pyRound(1.125)).toBe(1.12)
    expect(pyRound(0.35, 1)).toBe(0.3) // 0.35 is just below the tie in binary.
  })

  it('validates input', () => {
    expect(() => checkWriting({ text: '' })).toThrow()
    expect(() => checkWriting({ text: 'a'.repeat(20_001) })).toThrow()
  })
})
