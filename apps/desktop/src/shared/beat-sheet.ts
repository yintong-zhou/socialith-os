// Ported from skills/ig-reel/beats.py in instagram-agent-skill at d03c56b
// (skills/instagram-agent-skill, docs/SKILL_SPEC.md). Copyright (c) 2026 Jake Schincariol, MIT License:
// the above copyright notice and the permission notice in skills/instagram-agent-skill/LICENSE
// shall be included in all copies or substantial portions of the Software.
//
// Timings are a word-count estimate at a words-per-minute rate: close enough to plan an edit, not a
// substitute for recording it. Words are ASCII tokens and the stopword list is English.
import { z } from 'zod'
import { END, START, WORD } from './caption-lint'
import { words } from './hook-score'
import { MAX_SCRIPT_LENGTH } from './studio'

export const DEFAULT_WPM = 165
const HOOK_WINDOW = 3 // Seconds. Past this, the thumb has already decided.
const MAX_BEAT = 4 // Seconds on one idea with no change on screen.
const ABSTRACT_RUN = 3 // Beats in a row with nothing checkable in them.

// Python's str.splitlines() also breaks on the \x1c-\x1e separators.
// eslint-disable-next-line no-control-regex
const LINE_BREAK = /\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/
const SENTENCE = /[^.!?]+[.!?]*/g
export const BOUNDARY = String.raw`(?:(?<=${WORD})(?!${WORD})|(?<!${WORD})(?=${WORD}))`
const CONCRETE = new RegExp(String.raw`\$\s?\p{Nd}|${START}\p{Nd}[\p{Nd},.]*${BOUNDARY}|(?<!^)${START}[A-Z][a-z]{2,}${END}`, 'gu')
const STOPWORDS = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'if', 'of', 'to', 'in', 'on', 'for', 'with', 'that', 'this',
  'it', 'is', 'are', 'was', 'were', 'be', 'been', 'you', 'your', 'i', 'my', 'me', 'we', 'our', 'they', 'them', 'he', 'she',
  'so', 'just', 'not', 'no', 'do', 'did', 'does', 'have', 'has', 'had', 'will', 'can', 'at', 'as', 'by', 'from', 'out', 'up',
  'off', 'one', 'all'])

export const beatSheetInput = z.strictObject({
  // JavaScript's trim keeps \x85 and \x1c-\x1e, which split lines, so check for a non-empty line too.
  script: z.string().trim().min(1).max(MAX_SCRIPT_LENGTH)
    .refine((script) => script.split(LINE_BREAK).some((line) => line.trim()), 'Script has no lines'),
  wpm: z.number().min(60).max(400).default(DEFAULT_WPM),
  target: z.number().positive().max(600).optional()
})

const seconds = z.number().nonnegative()
const count = z.number().int().nonnegative()
const beatNumber = z.number().int().positive()
const beat = z.strictObject({
  n: beatNumber,
  start: seconds,
  duration: seconds,
  words: count,
  text: z.string(),
  concrete: count,
  label: z.enum(['hook', 'cta', 'hookCta', 'mid']).nullable(),
  flags: z.array(z.enum(['hookLong', 'longBeat']))
})
const note = z.discriminatedUnion('id', [
  z.strictObject({ id: z.literal('hookLong'), seconds, maxWords: count }),
  z.strictObject({ id: z.literal('hookAbstract') }),
  z.strictObject({ id: z.literal('longBeats'), beats: z.array(beatNumber) }),
  z.strictObject({ id: z.literal('abstractRun'), from: beatNumber, to: beatNumber }),
  z.strictObject({ id: z.literal('loop'), words: z.array(z.string()) }),
  z.strictObject({ id: z.literal('noLoop') }),
  z.strictObject({ id: z.literal('onTarget') }),
  z.strictObject({ id: z.literal('overTarget'), seconds, words: count }),
  z.strictObject({ id: z.literal('underTarget'), seconds, words: count })
])

export const beatSheetOutput = z.strictObject({
  wpm: z.number(),
  target: z.number().nullable(),
  totalSeconds: seconds,
  totalWords: count,
  beats: z.array(beat),
  notes: z.array(note)
})

export type BeatSheet = z.infer<typeof beatSheetOutput>
type Beat = BeatSheet['beats'][number]

// Python's round(x, digits) for non-negative x: correctly rounded on the exact binary value, exact ties to even.
export function pyRound(value: number, digits = 2): number {
  const rounded = Number(value.toFixed(digits)) // toFixed rounds exact ties up.
  if (!new RegExp(String.raw`\.\d{${digits}}50*$`).test(value.toFixed(100))) return rounded
  const units = Math.round(rounded * 10 ** digits)
  return units % 2 ? (units - 1) / 10 ** digits : rounded
}

// Python's re.sub(r"(\d)(?=(\d{3})+$)", r"\1,", token): put the thousands separator back for display.
const pretty = (token: string): string => token.replace(/(\p{Nd})(?=(?:\p{Nd}{3})+$)/gu, '$1,')

// One line is one beat, unless a line is too long to be one.
function splitBeats(script: string, wps: number): string[] {
  const beats: string[] = []
  for (const line of script.split(LINE_BREAK).map((value) => value.trim()).filter(Boolean)) {
    if (words(line).length / wps <= MAX_BEAT * 1.5) {
      beats.push(line)
      continue
    }
    // Long paragraph: break it at sentence ends so the timings mean something.
    let buffer = ''
    for (const part of (line.match(SENTENCE) ?? []).map((value) => value.trim()).filter(Boolean)) {
      const candidate = `${buffer} ${part}`.trim()
      if (buffer && words(candidate).length / wps > MAX_BEAT) {
        beats.push(buffer)
        buffer = part
      } else {
        buffer = candidate
      }
    }
    if (buffer) beats.push(buffer)
  }
  return beats
}

export function buildBeatSheet(input: z.input<typeof beatSheetInput>): BeatSheet {
  const { script, wpm, target } = beatSheetInput.parse(input)
  const wps = wpm / 60
  let clock = 0
  const beats: Beat[] = splitBeats(script, wps).map((text, index) => {
    const n = words(text).length
    const duration = n / wps
    const row: Beat = { n: index + 1, start: pyRound(clock), duration: pyRound(duration), words: n, text,
      concrete: Array.from(text.matchAll(CONCRETE)).length, label: null, flags: [] }
    clock += duration
    return row
  })
  const total = clock
  const first = beats[0]!
  const last = beats.at(-1)!

  // Upstream compares the rounded start and duration, so this does too.
  for (const row of beats) if (row.n === 1 || row.start + row.duration <= HOOK_WINDOW) row.label = 'hook'
  last.label = last.label === 'hook' ? 'hookCta' : 'cta'
  const half = total / 2
  for (const row of beats) if (!row.label && row.start <= half && half < row.start + row.duration) row.label = 'mid'

  const notes: BeatSheet['notes'] = []
  if (first.duration > HOOK_WINDOW) {
    first.flags.push('hookLong')
    notes.push({ id: 'hookLong', seconds: first.duration, maxWords: Math.trunc(HOOK_WINDOW * wps) })
  }
  if (first.concrete === 0) notes.push({ id: 'hookAbstract' })

  const longBeats = beats.filter((row) => row.duration > MAX_BEAT).map((row) => row.n)
  for (const row of beats) if (row.duration > MAX_BEAT) row.flags.push('longBeat')
  if (longBeats.length) notes.push({ id: 'longBeats', beats: longBeats })

  // Upstream notes each run once, when it reaches three beats, and names only those three.
  let run = 0
  let runStart = 0
  for (const row of beats) {
    if (row.concrete > 0) {
      run = 0
      continue
    }
    if (run++ === 0) runStart = row.n
    if (run === ABSTRACT_RUN) notes.push({ id: 'abstractRun', from: runStart, to: row.n })
  }

  // Does the last line hand you back to the first one?
  const keywords = (text: string): Set<string> => new Set(words(text).map((word) => word.toLowerCase())
    .filter((word) => !STOPWORDS.has(word)))
  const lastWords = keywords(last.text)
  const loop = [...keywords(first.text)].filter((word) => lastWords.has(word)).map(pretty).sort()
  notes.push(loop.length ? { id: 'loop', words: loop.slice(0, 3) } : { id: 'noLoop' })

  if (target) {
    const delta = total - target
    if (Math.abs(delta) <= target * 0.1) notes.push({ id: 'onTarget' })
    else notes.push({ id: delta > 0 ? 'overTarget' : 'underTarget', seconds: pyRound(Math.abs(delta)),
      words: Math.trunc(Math.abs(delta) * wps) })
  }

  return {
    wpm,
    target: target ?? null,
    totalSeconds: pyRound(total),
    totalWords: beats.reduce((sum, row) => sum + row.words, 0),
    beats,
    notes
  }
}
