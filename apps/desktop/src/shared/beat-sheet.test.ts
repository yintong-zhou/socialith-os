import { describe, expect, it } from 'vitest'
import { buildBeatSheet } from './beat-sheet'

// Expected values are derived by hand from beats.py at d03c56b. At 165 wpm one word takes 1/2.75 s.
const script = [
  'I lost $18,000 on one missing contract.',
  'Nobody checked the renewal date.',
  'It cost us three clients.',
  'Now every contract gets a second read.',
  'That is how one contract cost $18,000.'
].join('\n')

describe('buildBeatSheet', () => {
  it('times a script into labelled beats and notes', () => {
    expect(buildBeatSheet({ script, target: 30 })).toEqual({
      wpm: 165,
      target: 30,
      totalSeconds: 11.27,
      totalWords: 31,
      beats: [
        // "$18,000" counts twice, as upstream: "$1", then "000" after the comma.
        { n: 1, start: 0, duration: 2.55, words: 7, text: 'I lost $18,000 on one missing contract.', concrete: 2, label: 'hook', flags: [] },
        { n: 2, start: 2.55, duration: 1.82, words: 5, text: 'Nobody checked the renewal date.', concrete: 0, label: null, flags: [] },
        { n: 3, start: 4.36, duration: 1.82, words: 5, text: 'It cost us three clients.', concrete: 0, label: 'mid', flags: [] },
        { n: 4, start: 6.18, duration: 2.55, words: 7, text: 'Now every contract gets a second read.', concrete: 0, label: null, flags: [] },
        { n: 5, start: 8.73, duration: 2.55, words: 7, text: 'That is how one contract cost $18,000.', concrete: 2, label: 'cta', flags: [] }
      ],
      notes: [
        { id: 'abstractRun', from: 2, to: 4 },
        { id: 'loop', words: ['$18,000', 'contract'] },
        { id: 'underTarget', seconds: 18.73, words: 51 }
      ]
    })
    expect(buildBeatSheet({ script, target: 10 }).notes.at(-1)).toEqual({ id: 'overTarget', seconds: 1.27, words: 3 })
  })

  it('flags a long single-beat script, which is both hook and call to action', () => {
    const text = 'Basically everything you think about posting at the right time is completely wrong and here is why.'
    expect(buildBeatSheet({ script: text })).toMatchObject({
      totalSeconds: 6.18,
      beats: [{ duration: 6.18, words: 17, concrete: 0, label: 'hookCta', flags: ['hookLong', 'longBeat'] }],
      notes: [
        { id: 'hookLong', seconds: 6.18, maxWords: 8 },
        { id: 'hookAbstract' },
        { id: 'longBeats', beats: [1] },
        // Hook and last beat are the same line, so it always loops.
        { id: 'loop', words: ['about', 'basically', 'completely'] }
      ]
    })
  })

  it('splits a long line at sentence ends and counts a capital inside the beat', () => {
    const sheet = buildBeatSheet({ script: 'One. Two three four five six seven eight nine ten eleven. Twelve thirteen fourteen fifteen sixteen seventeen.' })
    expect(sheet.beats).toEqual([
      // Exactly 4 s is not over the 4 s limit. "Two" starts a sentence inside the beat, so it counts.
      { n: 1, start: 0, duration: 4, words: 11, text: 'One. Two three four five six seven eight nine ten eleven.', concrete: 1, label: 'hook', flags: ['hookLong'] },
      { n: 2, start: 4, duration: 2.18, words: 6, text: 'Twelve thirteen fourteen fifteen sixteen seventeen.', concrete: 0, label: 'cta', flags: [] }
    ])
    expect(sheet.notes).toEqual([{ id: 'hookLong', seconds: 4, maxWords: 8 }, { id: 'noLoop' }])
  })

  it('splits lines like Python and labels every beat inside the first 3 seconds as hook', () => {
    const sheet = buildBeatSheet({ script: 'Stop.\r\nRight now.\u2028\n\n  This line is the one that runs long enough.  ' })
    expect(sheet.beats.map(({ start, duration, label }) => ({ start, duration, label }))).toEqual([
      { start: 0, duration: 0.36, label: 'hook' },
      { start: 0.36, duration: 0.73, label: 'hook' },
      { start: 1.09, duration: 3.27, label: 'cta' }
    ])
    expect(sheet.notes).toEqual([{ id: 'hookAbstract' }, { id: 'abstractRun', from: 1, to: 3 }, { id: 'noLoop' }])
  })

  it('rounds exact ties to even, like Python', () => {
    // 3 words at 160 wpm is exactly 1.125 s: Python rounds it to 1.12, Math.round would give 1.13.
    expect(buildBeatSheet({ script: 'Three words here', wpm: 160, target: 1.2 })).toMatchObject({
      totalSeconds: 1.12,
      beats: [{ duration: 1.12 }],
      notes: [{ id: 'hookAbstract' }, { id: 'loop' }, { id: 'onTarget' }]
    })
  })

  it('keeps Unicode word boundaries and ASCII word counts like Python', () => {
    expect(buildBeatSheet({ script: 'Ecco la Città di Milano 3.' }).beats[0]).toMatchObject({ words: 6, concrete: 2 })
    // Upstream words are ASCII tokens: "Caffè2" is "Caff" and "2", "è" is not a word, "perché" is "perch".
    expect(buildBeatSheet({ script: 'Caffè2 costa poco' }).beats[0]).toMatchObject({ words: 4, concrete: 0 })
    expect(buildBeatSheet({ script: 'perché è così' }).beats[0]).toMatchObject({ words: 2 })
  })

  it('validates input', () => {
    expect(() => buildBeatSheet({ script: '' })).toThrow()
    expect(() => buildBeatSheet({ script: ' \n ' })).toThrow()
    expect(() => buildBeatSheet({ script: '\x85' })).toThrow('Script has no lines')
    expect(() => buildBeatSheet({ script: '\x1c \x1e' })).toThrow('Script has no lines')
    expect(() => buildBeatSheet({ script: 'x'.repeat(20_001) })).toThrow()
    expect(() => buildBeatSheet({ script, wpm: 59 })).toThrow()
    expect(() => buildBeatSheet({ script, wpm: 401 })).toThrow()
    expect(() => buildBeatSheet({ script, target: 0 })).toThrow()
  })
})
