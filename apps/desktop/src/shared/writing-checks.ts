// Ported from skills/ig-human/detect.py and slop.json in instagram-agent-skill at d03c56b
// (skills/instagram-agent-skill, docs/SKILL_SPEC.md). Copyright (c) 2026 Jake Schincariol, MIT License:
// the above copyright notice and the permission notice in skills/instagram-agent-skill/LICENSE
// shall be included in all copies or substantial portions of the Software.
//
// Five local heuristics about how a text reads: sentence variety, specifics, stock phrases, typography and
// voice, each 0 to 100, higher reads better. They are tuned for English, describe the text only, and make
// no claim about who or what wrote it or how any detector scores it.
import { z } from 'zod'
import { BOUNDARY, pyRound } from './beat-sheet'
import { END, START, WORD } from './caption-lint'
import { EMOJI_SEQUENCE, STRUCTURES, matchStructures, pstdev, sentenceLengths, variation } from './humanize'
import { MAX_SCRIPT_LENGTH } from './studio'

// slop.json's words, then its phrases, unchanged: the score keeps upstream's list, including the terms the
// humanizer no longer swaps.
const STOCK_TERMS = [
  'delve into', 'delve', 'dive deep into', 'deep dive', 'leverage', 'leveraging', 'utilize', 'utilizing', 'harness',
  'embark on', 'foster', 'facilitate', 'showcase', 'unlock', 'elevate', 'streamline', 'spearhead', 'underscore',
  'underscores', 'cultivate', 'amplify', 'curate', 'curated', 'empower', 'revolutionize', 'transformative', 'robust',
  'seamless', 'seamlessly', 'pivotal', 'crucial', 'vital', 'comprehensive', 'cutting-edge', 'game-changing',
  'game-changer', 'groundbreaking', 'unparalleled', 'invaluable', 'meticulous', 'meticulously', 'myriad of', 'myriad',
  'multifaceted', 'holistic', 'bespoke', 'innovative', 'profound', 'remarkable', 'compelling', 'tapestry', 'realm',
  'landscape', 'journey', 'testament to', 'cornerstone', 'beacon', 'paradigm', 'synergy', 'ecosystem',
  'treasure trove', 'plethora of', 'plethora', 'arsenal', 'north star', 'moreover', 'furthermore', 'additionally',
  'nevertheless', 'consequently', 'thus', 'hence', 'notably', 'importantly', 'ultimately', 'in essence',
  'in conclusion', 'when it comes to', 'in order to', 'a wide range of', 'it is worth noting that', 'supercharge',
  'skyrocket', 'unleash', 'effortlessly', 'captivating', 'stunning', 'breathtaking', 'iconic', 'must-have',
  'no-brainer', 'hidden gem', 'secret sauce', 'ultimate guide', 'level up', 'hack', 'in today\'s fast-paced world',
  'in today\'s digital age', 'in the ever-evolving landscape of', 'in the ever-changing world of', 'let\'s face it',
  'here\'s the thing', 'picture this', 'imagine a world where', 'it\'s no secret that', 'we\'ve all been there',
  'let that sink in', 'the choice is yours', 'food for thought', 'the future is here', 'what are your thoughts?',
  'drop a comment below', 'at the end of the day', 'needle-moving', 'move the needle', 'a testament to',
  'had the opportunity to', 'i am excited to announce', 'i\'m thrilled to share', 'i am humbled to',
  'without further ado', 'buckle up', 'the harsh truth is', 'spoiler alert', 'read that again', 'you\'re welcome',
  'save this for later', 'who\'s with me', 'stop scrolling', 'don\'t scroll past this',
  'in this video i\'m going to show you', 'in today\'s video', 'watch till the end', 'you won\'t believe',
  'nobody is talking about this', 'no one is talking about this', 'this changed everything', 'this is your sign to',
  'little did i know', 'fast forward to today', 'and just like that', 'the rest is history', 'run don\'t walk',
  'trust me on this one', 'don\'t sleep on this', 'follow for more', 'hit follow for more', 'double tap if',
  'tag someone who needs this', 'let me know in the comments', 'share this with someone who needs it',
  'the algorithm loves', 'beat the algorithm', 'go viral overnight'
]

const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Each term is counted on its own, as upstream does, so "delve into" also counts as "delve".
const STOCK = STOCK_TERMS.map((find) => ({ find, pattern: new RegExp(`${BOUNDARY}${escape(find).replaceAll(' ', String.raw`\s+`)}${BOUNDARY}`, 'giu') }))
const WORDS = /[A-Za-z']+/g // ASCII letters and apostrophes, as upstream: "don’t" is two words.
const CONTRACTIONS = new RegExp(String.raw`${START}${WORD}+'(?:s|t|re|ve|ll|d|m)${END}`, 'giu')
const PRONOUNS = new RegExp(String.raw`${START}(?:i|me|my|mine|we|us|our|you|your)${END}`, 'giu')
const NUMBERS = new RegExp(String.raw`${START}\p{Nd}[\p{Nd},.]*%?${BOUNDARY}|\$\p{Nd}`, 'gu')
const PROPER = new RegExp(String.raw`(?<![.!?]\s)(?<!^)${START}[A-Z][a-z]{2,}${END}`, 'gmu')
const BULLETS = /^\s*[-*•]\s+(.+)$/gm

export const WRITING_CHECKS = ['sentenceVariety', 'specifics', 'stockPhrases', 'typography', 'voice'] as const

export const writingChecksInput = z.strictObject({ text: z.string().min(1).max(MAX_SCRIPT_LENGTH) })

const score = z.number().min(0).max(100)
const count = z.number().int().nonnegative()
const rate = z.number().nonnegative()
export const writingChecksOutput = z.strictObject({
  // Always one of each, in WRITING_CHECKS order.
  checks: z.array(z.discriminatedUnion('id', [
    z.strictObject({ id: z.literal('sentenceVariety'), score, tooShort: z.boolean(), sentences: count, variation: rate.nullable() }),
    z.strictObject({ id: z.literal('specifics'), score, tooShort: z.boolean(), words: count, markers: count.nullable(), per100: rate.nullable() }),
    z.strictObject({ id: z.literal('stockPhrases'), score, tooShort: z.boolean(), words: count, hits: count, per100: rate, found: z.array(z.string()) }),
    z.strictObject({ id: z.literal('typography'), score, invisible: count, emDashes: count, curlyQuotes: count, ellipses: count, hardSpaces: count }),
    z.strictObject({ id: z.literal('voice'), score, tooShort: z.boolean(), words: count, contractions: rate.nullable(), pronouns: rate.nullable(),
      patterns: z.array(z.enum(STRUCTURES)), tells: count, uniformBullets: z.boolean() })
  ])),
  overall: score,
  verdict: z.enum(['ready', 'review', 'fix']),
  weakest: z.enum(WRITING_CHECKS).nullable()
})

export type WritingChecks = z.infer<typeof writingChecksOutput>

const clamp = (n: number): number => Math.max(0, Math.min(100, n))
// Map value onto 0-100, where `good` gives 100 and `poor` gives 0.
const scale = (value: number, good: number, poor: number): number => good === poor ? 50 : clamp((value - poor) / (good - poor) * 100)
const occurrences = (text: string, chars: string): number => Array.from(text).filter((char) => chars.includes(char)).length

export function checkWriting(input: z.input<typeof writingChecksInput>): WritingChecks {
  const { text } = writingChecksInput.parse(input)
  const words = text.match(WORDS) ?? []
  const per100 = 100 / words.length
  const short = words.length < 25

  const lengths = sentenceLengths(text)
  const cv = lengths.length < 4 ? null : variation(lengths)
  const sentenceVariety = { id: 'sentenceVariety' as const, score: cv === null ? 50 : scale(cv, 0.7, 0.22), tooShort: cv === null,
    sentences: lengths.length, variation: cv === null ? null : pyRound(cv) }

  const markers = (text.match(NUMBERS)?.length ?? 0) + new Set(text.match(PROPER)).size
  const specifics = { id: 'specifics' as const, score: short ? 50 : scale(markers * per100, 6, 0.5), tooShort: short, words: words.length,
    markers: short ? null : markers, per100: short ? null : pyRound(markers * per100, 1) }

  const found = STOCK.map(({ find, pattern }) => ({ find, hits: text.match(pattern)?.length ?? 0 })).filter(({ hits }) => hits > 0)
  const hits = found.reduce((sum, term) => sum + term.hits, 0)
  const density = words.length ? hits * 100 / words.length : 0
  const stockPhrases = { id: 'stockPhrases' as const, score: words.length ? scale(density, 0, 4) : 50, tooShort: !words.length,
    words: words.length, hits, per100: pyRound(density, 1), found: found.map(({ find }) => find).sort() }

  // Characters the plain writing check would change. Not upstream: format characters that hold an emoji
  // sequence together are not counted.
  const plain = text.split(EMOJI_SEQUENCE).filter((_, index) => index % 2 === 0).join('')
  const invisible = Array.from(plain.matchAll(/\p{Cf}/gu)).length
  const emDashes = occurrences(text, '—')
  const curlyQuotes = occurrences(text, '‘’“”')
  const ellipses = occurrences(text, '…')
  const hardSpaces = occurrences(text, '\u00A0\u202F\u2009')
  const weighted = invisible * 4 + emDashes * 2 + curlyQuotes + ellipses + hardSpaces
  const typography = { id: 'typography' as const, score: scale(weighted * 1000 / Math.max(Array.from(text).length, 1), 0, 12),
    invisible, emDashes, curlyQuotes, ellipses, hardSpaces }

  const contractions = (text.match(CONTRACTIONS)?.length ?? 0) * per100
  const pronouns = (text.match(PRONOUNS)?.length ?? 0) * per100
  const patterns = matchStructures(text)
  const tells = patterns.reduce((sum, pattern) => sum + pattern.count, 0)
  const bullets = Array.from(text.matchAll(BULLETS), (match) => match[1]!.split(/\s+/).filter(Boolean).length)
  const uniformBullets = bullets.length >= 3 && pstdev(bullets) < 1.6
  const voiceScore = scale(contractions, 3, 0) * 0.35 + scale(pronouns, 8, 1) * 0.35 + clamp(100 - tells * 22) * 0.3 - (uniformBullets ? 12 : 0)
  const voice = { id: 'voice' as const, score: short ? 50 : clamp(voiceScore), tooShort: short, words: words.length,
    contractions: short ? null : pyRound(contractions, 1), pronouns: short ? null : pyRound(pronouns, 1),
    patterns: patterns.map(({ id }) => id), tells, uniformBullets }

  const checks = [sentenceVariety, specifics, stockPhrases, typography, voice] as const
  const scores = checks.map((check) => check.score)
  const lowest = Math.min(...scores)
  const overall = scores.reduce((sum, value) => sum + value, 0) / scores.length * 0.6 + lowest * 0.4
  const verdict = overall >= 70 && lowest >= 55 ? 'ready' : overall >= 50 ? 'review' : 'fix'
  return {
    checks: [
      { ...sentenceVariety, score: pyRound(sentenceVariety.score, 1) },
      { ...specifics, score: pyRound(specifics.score, 1) },
      { ...stockPhrases, score: pyRound(stockPhrases.score, 1) },
      { ...typography, score: pyRound(typography.score, 1) },
      { ...voice, score: pyRound(voice.score, 1) }
    ],
    overall: pyRound(overall, 1),
    verdict,
    weakest: verdict === 'ready' ? null : checks.find((check) => check.score === lowest)!.id
  }
}
