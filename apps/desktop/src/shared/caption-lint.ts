// Ported from skills/ig-caption/caption.py in instagram-agent-skill at d03c56b
// (skills/instagram-agent-skill, docs/SKILL_SPEC.md). Copyright (c) 2026 Jake Schincariol, MIT License:
// the above copyright notice and the permission notice in skills/instagram-agent-skill/LICENSE
// shall be included in all copies or substantial portions of the Software.
//
// English-tuned heuristics: the ask patterns and generic tags are English. Results describe the
// text, not reach.
import { z } from 'zod'
import { MAX_CAPTION_LENGTH, captionInput } from './studio'

export const CAPTION_VISIBLE_CHARACTERS = 125 // Roughly where the feed cuts to "... more".
export const CAPTION_HASHTAG_LIMIT = 5 // Instagram's stated cap since 18 Dec 2025, per the upstream skill.

// Python's \b and \d are Unicode-aware; JavaScript's are ASCII-only. These keep Italian words whole.
export const WORD = String.raw`[\p{L}\p{M}\p{N}_]`
export const START = String.raw`(?<!${WORD})`
export const END = String.raw`(?!${WORD})`

const HASHTAG = /(?:^|\s)(#[A-Za-z0-9_]+)/gu
const MENTION = /(?:^|\s)(@[A-Za-z0-9_.]+)/gu
const LINK = new RegExp(String.raw`https?://\S+|${START}www\.\S+|${START}[a-z0-9-]+\.(?:com|co|io|net|org|ai|app)/\S*`, 'giu')
const EMOJI = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF\u2190-\u21FF]|\uFE0F/gu // Each code point counts, as in Python.
const CONCRETE = new RegExp(String.raw`\$\s?\p{Nd}|${START}\p{Nd}[\p{Nd},.]*${END}|(?<!^)${START}[A-Z][a-z]{2,}${END}`, 'gmu')

export const CAPTION_ASKS = ['keyword', 'dm', 'save', 'share', 'follow', 'linkInBio', 'swipe', 'question'] as const
const ASK_PATTERNS: Array<[RegExp, (typeof CAPTION_ASKS)[number]]> = [
  [String.raw`comment (?:the word |")?[A-Z0-9]{2,}`, 'keyword'],
  [String.raw`(?:dm|message) me`, 'dm'],
  [String.raw`save (?:this|it)`, 'save'],
  [String.raw`share (?:this|it)`, 'share'],
  [String.raw`follow (?:me|for)`, 'follow'],
  [String.raw`link in (?:my )?bio`, 'linkInBio'],
  [String.raw`(?:swipe|tap) (?:through|left|right|for|to)`, 'swipe'],
  [String.raw`tell me|${START}what would you|${START}which one`, 'question']
].map(([pattern, ask]) => [new RegExp(`${START}(?:${pattern})${END}`, 'iu'), ask] as [RegExp, (typeof CAPTION_ASKS)[number]])

const GENERIC_TAGS = new Set(['#viral', '#fyp', '#explore', '#explorepage', '#foryou', '#foryoupage', '#trending',
  '#instagood', '#love', '#follow', '#like4like', '#reels', '#reelsinstagram', '#viralreels', '#instadaily'])

export const captionLintInput = z.strictObject({
  caption: captionInput,
  keywords: z.array(z.string().trim().min(1).max(100)).max(10).default([])
})

const status = z.enum(['pass', 'warn', 'fail'])
const count = z.number().int().nonnegative()
const finding = z.discriminatedUnion('check', [
  z.strictObject({ check: z.literal('length'), status, characters: count, limit: count }),
  z.strictObject({ check: z.literal('firstLine'), status, reason: z.enum(['blank', 'opensOnTag', 'cut', 'fits']), characters: count }),
  z.strictObject({ check: z.literal('concreteHook'), status, count }),
  z.strictObject({ check: z.literal('hashtags'), status, reason: z.enum(['overLimit', 'generic', 'ok']), tags: z.array(z.string()), generic: z.array(z.string()) }),
  z.strictObject({ check: z.literal('tagPlacement'), status, reason: z.enum(['none', 'visible', 'belowFold']) }),
  z.strictObject({ check: z.literal('links'), status, count }),
  z.strictObject({ check: z.literal('oneAsk'), status, asks: z.array(z.enum(CAPTION_ASKS)) }),
  z.strictObject({ check: z.literal('emoji'), status, count, per100: z.number().nonnegative() }),
  z.strictObject({ check: z.literal('searchTerms'), status, found: z.array(z.string()), missing: z.array(z.string()), visible: count })
])

export const captionLintOutput = z.strictObject({
  characters: count,
  visible: z.string(),
  truncated: z.boolean(),
  hashtags: z.array(z.string()),
  mentions: z.array(z.string()),
  links: z.array(z.string()),
  findings: z.array(finding),
  verdict: z.enum(['ready', 'review', 'fix'])
})

export type CaptionLint = z.infer<typeof captionLintOutput>
export type CaptionFinding = CaptionLint['findings'][number]

const codePoints = (text: string): string[] => Array.from(text)
const groups = (text: string, pattern: RegExp): string[] => Array.from(text.matchAll(pattern), (match) => match[1] ?? match[0])

export function lintCaption(input: z.input<typeof captionLintInput>): CaptionLint {
  const { caption, keywords } = captionLintInput.parse(input)
  const text = caption.trim()
  const characters = codePoints(text).length
  const firstLine = (text.split('\n')[0] ?? '').trim()
  const firstLineCharacters = codePoints(firstLine).length
  const visible = codePoints(text).slice(0, CAPTION_VISIBLE_CHARACTERS).join('')
  const tags = groups(text, HASHTAG)
  const links = groups(text, LINK)
  const emoji = groups(text, EMOJI).length
  const asks = ASK_PATTERNS.filter(([pattern]) => pattern.test(text)).map(([, ask]) => ask)
  const generic = tags.filter((tag) => GENERIC_TAGS.has(tag.toLowerCase()))
  const concrete = groups(visible, CONCRETE).length
  const findings: CaptionFinding[] = []

  findings.push({ check: 'length', status: characters > MAX_CAPTION_LENGTH ? 'fail' : 'pass', characters, limit: MAX_CAPTION_LENGTH })

  if (!firstLine) findings.push({ check: 'firstLine', status: 'fail', reason: 'blank', characters: 0 })
  else if (firstLine.startsWith('#') || firstLine.startsWith('@')) findings.push({ check: 'firstLine', status: 'fail', reason: 'opensOnTag', characters: firstLineCharacters })
  else if (firstLineCharacters > CAPTION_VISIBLE_CHARACTERS) findings.push({ check: 'firstLine', status: 'warn', reason: 'cut', characters: firstLineCharacters })
  else findings.push({ check: 'firstLine', status: 'pass', reason: 'fits', characters: firstLineCharacters })

  findings.push({ check: 'concreteHook', status: concrete > 0 ? 'pass' : 'warn', count: concrete })

  if (tags.length > CAPTION_HASHTAG_LIMIT) findings.push({ check: 'hashtags', status: 'fail', reason: 'overLimit', tags, generic })
  else findings.push({ check: 'hashtags', status: generic.length > 0 ? 'warn' : 'pass', reason: generic.length > 0 ? 'generic' : 'ok', tags, generic })

  const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const tagVisible = tags.some((tag) => new RegExp(`(?:^|\\s)${escape(tag)}${END}`, 'u').test(visible))
  findings.push(tags.length === 0 ? { check: 'tagPlacement', status: 'pass', reason: 'none' }
    : { check: 'tagPlacement', status: tagVisible ? 'warn' : 'pass', reason: tagVisible ? 'visible' : 'belowFold' })

  findings.push({ check: 'links', status: links.length > 0 ? 'warn' : 'pass', count: links.length })
  findings.push({ check: 'oneAsk', status: asks.length === 1 ? 'pass' : 'warn', asks })

  const per100 = Math.round((emoji * 1000) / Math.max(characters, 1)) / 10
  findings.push({ check: 'emoji', status: (emoji * 100) / Math.max(characters, 1) > 4 ? 'warn' : 'pass', count: emoji, per100 })

  if (keywords.length > 0) {
    const lower = text.toLowerCase()
    const found = keywords.filter((keyword) => lower.includes(keyword.toLowerCase()))
    const missing = keywords.filter((keyword) => !lower.includes(keyword.toLowerCase()))
    const inVisible = found.filter((keyword) => visible.toLowerCase().includes(keyword.toLowerCase())).length
    findings.push({ check: 'searchTerms', status: missing.length === 0 ? 'pass' : found.length > 0 ? 'warn' : 'fail', found, missing, visible: inVisible })
  }

  const verdict = findings.some((item) => item.status === 'fail') ? 'fix' : findings.some((item) => item.status === 'warn') ? 'review' : 'ready'
  return { characters, visible, truncated: characters > CAPTION_VISIBLE_CHARACTERS, hashtags: tags, mentions: groups(text, MENTION), links, findings, verdict }
}
