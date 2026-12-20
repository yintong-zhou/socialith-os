// Ported from skills/ig-reel/hookscore.py in instagram-agent-skill at d03c56b
// (skills/instagram-agent-skill, docs/SKILL_SPEC.md). Copyright (c) 2026 Jake Schincariol, MIT License:
// the above copyright notice and the permission notice in skills/instagram-agent-skill/LICENSE
// shall be included in all copies or substantial portions of the Software.
//
// English-tuned heuristics: words are ASCII tokens and every word list is English. Upstream tested them
// on 74 real hooks: good at telling a real hook from a deliberately bad one, close to a coin flip at
// telling a creator's hits from their misses. A score describes the text, not how far it will travel.
import { z } from 'zod'
import { END, START, WORD } from './caption-lint'

export const HOOK_CHECKS = ['length', 'specificity', 'stakes', 'frontload', 'address'] as const
export const HOOK_FLAGS = ['stopScrolling', 'preamble', 'greeting', 'hashtag', 'emoji'] as const
export const MAX_HOOK_LENGTH = 500

const WORD_TOKEN = /[A-Za-z0-9$%'’-]+/g
const DIGIT_COMMA = /(?<=\p{Nd}),(?=\p{Nd})/gu
const unit = ['%', 'k', 'x', 'hrs?', 'hours?', 'mins?', 'minutes?', 'days?', 'weeks?', 'months?', 'years?']
  .map((value) => value === '%' ? value : `${value}${END}`).join('|')
const NUMBER_SOURCE = String.raw`\$\s?\p{Nd}[\p{Nd},]*(?:\.\p{Nd}+)?|${START}\p{Nd}[\p{Nd},]*(?:\.\p{Nd}+)?\s?(?:${unit})?`
const NUMBER = new RegExp(NUMBER_SOURCE, 'giu')
const NUMBER_AT_START = new RegExp(`^(?:${NUMBER_SOURCE})`, 'iu')
const PROPER = new RegExp(String.raw`(?<!^)${START}[A-Z][a-z]{2,}${END}`, 'gu')
const PRICE = /\$\s?\p{Nd}/u
const HASHTAG = new RegExp(String.raw`(?:^|\s)#${WORD}`, 'u')
const EMOJI = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u
const VIEWER = new RegExp(`${START}(?:you|your|you're|youre|yourself)${END}`, 'u')
const FIRST_PERSON = new RegExp(`${START}(?:i|my|me|we|our)${END}`, 'u')

// "one" and "first" are left out upstream: they are filler more often than a quantity.
const SPOKEN_NUMBERS = new Set(['zero', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'fifteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred',
  'thousand', 'million', 'billion', 'dozen', 'half', 'twice', 'triple'])
const MONEY_WORDS = new Set(['dollars', 'dollar', 'bucks', 'grand', 'percent', 'cents', 'millionaire', 'billionaire',
  'revenue', 'profit', 'salary', 'rent'])
const STAKES = new Set(['stop', 'never', 'wrong', 'mistake', 'mistakes', 'lost', 'lose', 'losing', 'cost', 'costs', 'broke',
  'broken', 'failed', 'failure', 'fail', 'nobody', 'no', 'not', "don't", 'dont', "doesn't", "didn't", "can't", "won't",
  'quit', 'quitting', 'fired', 'deleted', 'delete', 'killed', 'kills', 'kill', 'replaced', 'replaces', 'cut', 'beat',
  'free', 'paid', 'charged', 'hired', 'saved', 'first', 'banned', 'illegal', 'worst', 'hate', 'hated', 'wasted', 'waste',
  'scam', 'lie', 'lied', 'lying', 'truth', 'secret', 'hidden', 'stole', 'stolen', 'before', 'until', 'instead', 'but',
  'except', 'unless', 'problem', 'risk', 'danger', 'warning', 'regret', 'wish', 'should', "shouldn't", 'still', 'already',
  'only', 'without', 'versus', 'vs', 'actually'])
const WEAK_OPENERS = ['so', 'ok', 'okay', 'hey', 'hi', 'hello', 'guys', 'yo', 'alright', 'welcome', 'today', 'basically',
  'honestly', 'look', 'listen', 'um', 'just', 'let', 'lets', "let's", 'i wanted', 'i want', 'one of', 'have you', 'did you',
  'do you', 'are you', 'in this', 'in today', 'the thing', 'a lot', 'there is', 'there are', 'this is', 'it is', 'as a',
  'when it', "if you've", 'you know']
const IMPERATIVES = new Set(['stop', 'steal', 'copy', 'delete', 'try', 'watch', 'read', 'save', 'use', 'build', 'make',
  'write', 'send', 'take', 'start', 'quit', 'never', 'always', "don't", 'dont', 'do', 'put', 'run', 'check'])
const DEALBREAKERS: Array<[RegExp, (typeof HOOK_FLAGS)[number]]> = [
  [/^\s*(?:stop scrolling|don'?t scroll)/iu, 'stopScrolling'],
  [new RegExp(`${START}(?:in (?:this|today'?s) (?:video|reel)|i'?m going to show you|i'?ll show you how)${END}`, 'iu'), 'preamble'],
  [/^\s*(?:hey |hi |what'?s up |welcome )/iu, 'greeting'],
  [HASHTAG, 'hashtag'],
  [EMOJI, 'emoji']
]

export const hookScoreInput = z.strictObject({
  hooks: z.array(z.string().trim().min(1).max(MAX_HOOK_LENGTH)).min(1).max(10)
})

const score = z.number().min(0).max(100)
const count = z.number().int().nonnegative()
const hookResult = z.strictObject({
  hook: z.string(),
  score,
  verdict: z.enum(['strong', 'ok', 'weak']),
  weakest: z.enum(HOOK_CHECKS),
  flags: z.array(z.enum(HOOK_FLAGS)),
  checks: z.strictObject({
    length: z.strictObject({ score, words: count, characters: count, seconds: z.number().nonnegative() }),
    specificity: z.strictObject({ score, count, markers: z.array(z.string()) }),
    stakes: z.strictObject({ score, markers: z.array(z.string()), price: z.boolean() }),
    frontload: z.strictObject({ score, payload: z.number().int().positive().nullable(), weakOpener: z.string().nullable() }),
    address: z.strictObject({ score, reason: z.enum(['viewer', 'imperative', 'firstPerson', 'thirdPerson']) })
  })
})

export const hookScoreOutput = z.strictObject({ results: z.array(hookResult) })

export type HookScore = z.infer<typeof hookResult>

const clamp = (value: number): number => Math.max(0, Math.min(100, value))
const round1 = (value: number): number => Math.round(value * 10) / 10
// "$18,000" is one word when spoken, so it is one word here too.
export const words = (text: string): string[] => text.replace(DIGIT_COMMA, '').match(WORD_TOKEN) ?? []
const lowered = (tokens: string[]): string[] => tokens.map((token) => token.toLowerCase().replace(/^['’]+|['’]+$/g, ''))

function scoreHook(text: string): HookScore {
  const tokens = words(text)
  const low = lowered(tokens)

  const characters = Array.from(text.trim()).length
  const n = tokens.length
  let length = n >= 5 && n <= 12 ? 100 : n < 5 ? clamp(100 - (5 - n) * 20) : clamp(100 - (n - 12) * 11)
  if (characters > 60) length -= 12 // Two lines of big on-screen text.

  const numbers = Array.from(text.matchAll(NUMBER), ([match]) => match.trim()).filter(Boolean)
  const propers = [...new Set(Array.from(text.matchAll(PROPER), ([match]) => match))]
  const spoken = low.filter((token) => SPOKEN_NUMBERS.has(token) || MONEY_WORDS.has(token))
  const hits = numbers.length + propers.length + spoken.length

  const stakeMarkers = [...new Set(low.filter((token) => STAKES.has(token)))].sort()
  const price = PRICE.test(text)
  const stakeCount = stakeMarkers.length + (price ? 1 : 0)

  const opener = low.slice(0, 2).join(' ')
  // Upstream matches the opener by prefix, so "someone" counts as "so" and "your" as "yo". Kept for parity.
  const weakOpener = n > 0 ? WEAK_OPENERS.find((weak) => opener.startsWith(weak)) ?? null : null
  // Upstream also tests proper nouns here, but its (?<!^) lookbehind can never match at the start of a
  // token, so a name is never the payload. Left out for parity.
  const payloadIndex = low.findIndex((token, index) => STAKES.has(token) || SPOKEN_NUMBERS.has(token)
    || MONEY_WORDS.has(token) || NUMBER_AT_START.test(tokens[index] ?? ''))
  const base = payloadIndex < 0 ? 30 : payloadIndex <= 3 ? 100 : payloadIndex <= 6 ? 70 : 40
  const frontload = n === 0 ? 0 : clamp(base - (weakOpener ? 30 : 0))

  const lowerText = text.toLowerCase()
  const address = VIEWER.test(lowerText) ? { score: 100, reason: 'viewer' as const }
    : IMPERATIVES.has(low[0] ?? '') ? { score: 90, reason: 'imperative' as const }
      : FIRST_PERSON.test(lowerText) ? { score: 70, reason: 'firstPerson' as const }
        : { score: 35, reason: 'thirdPerson' as const }

  const checks = {
    length: { score: clamp(length), words: n, characters, seconds: round1(n / 2.75) }, // About 165 spoken words a minute.
    specificity: { score: hits === 0 ? 15 : clamp(45 + hits * 30), count: hits,
      markers: [...numbers.slice(0, 2), ...propers.sort().slice(0, 2), ...spoken.slice(0, 2)] },
    stakes: { score: stakeCount === 0 ? 20 : stakeCount === 1 ? 70 : 100, markers: stakeMarkers, price },
    frontload: { score: frontload, payload: payloadIndex < 0 || n === 0 ? null : payloadIndex + 1, weakOpener },
    address
  }
  const flags = DEALBREAKERS.filter(([pattern]) => pattern.test(text)).map(([, flag]) => flag)
  const scores = HOOK_CHECKS.map((check) => checks[check].score)
  const lowest = Math.min(...scores)
  // The weakest property caps the hook: one bad property is enough for the thumb to keep moving.
  const overall = clamp((scores.reduce((sum, value) => sum + value, 0) / scores.length) * 0.6 + lowest * 0.4 - flags.length * 15)
  const verdict = overall >= 70 && lowest >= 55 && flags.length === 0 ? 'strong' : overall >= 50 ? 'ok' : 'weak'

  return {
    hook: text,
    score: round1(overall),
    verdict,
    weakest: HOOK_CHECKS[scores.indexOf(lowest)] ?? 'length',
    flags,
    checks
  }
}

export function scoreHooks(input: z.input<typeof hookScoreInput>): z.infer<typeof hookScoreOutput> {
  return { results: hookScoreInput.parse(input).hooks.map(scoreHook) }
}
