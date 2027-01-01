// The ranking is ported from skills/ig-viral/swipe.py in instagram-agent-skill at d03c56b
// (skills/instagram-agent-skill, docs/SKILL_SPEC.md). Copyright (c) 2026 Jake Schincariol, MIT License:
// the above copyright notice and the permission notice in skills/instagram-agent-skill/LICENSE
// shall be included in all copies or substantial portions of the Software.
//
// Reels of other accounts that the operator read on Instagram and entered by hand (YIN-86). Nothing here is read from Instagram.
// Unlike upstream, followers never stand in for the usual views, and a figure such as "1.2M" is read, not stripped to its digits.
import { z } from 'zod'
import { accountHandle } from './accounts'
import { MAX_HOOK_LENGTH } from './hook-score'
import { line } from './niche'
import { parsePermalink } from './publications'
import { normalizeResearchText } from './research'

/** In the order of pasted columns without a header. */
export const REEL_FIELDS = ['account', 'usualViews', 'views', 'hook', 'followers', 'permalink', 'publishedOn'] as const
export type ReelField = typeof REEL_FIELDS[number]
export const REQUIRED_REEL_FIELDS: readonly ReelField[] = ['account', 'views', 'hook']
export const MAX_ADDED_REELS = 500
/** Below these the ranking is shown with a warning. */
export const ENOUGH_REELS = 40
export const ENOUGH_ACCOUNTS = 6
const SIGNAL = 3
const NORMAL = 1.5

/** Null is a missing figure, never zero. */
export const reelInput = z.strictObject({
  account: accountHandle,
  /** The median views of the recent Reels of the account, as the operator estimated it. */
  usualViews: z.int().positive().nullable(),
  views: z.int().nonnegative(),
  /** The opening line, spoken or on screen, in the words of its author. */
  hook: line(MAX_HOOK_LENGTH),
  followers: z.int().nonnegative().nullable(),
  /** In the one form parsePermalink gives. */
  permalink: z.string().max(500).refine((value) => parsePermalink(value)?.permalink === value).nullable(),
  publishedOn: z.iso.date().nullable()
})
export type ReelInput = z.infer<typeof reelInput>
/** `enteredAt` is when the operator entered the figures, or last changed one. */
export type CollectedReel = ReelInput & { id: string; enteredAt: number }
export type AddReelsResult = { added: number; reels: CollectedReel[] }
export type UpdateReelResult = { kind: 'saved'; reels: CollectedReel[] } | { kind: 'duplicate' }

const UNITS: Record<string, number> = { k: 1e3, mila: 1e3, m: 1e6, mln: 1e6, b: 1e9, mld: 1e9 }

/** A count as Instagram and spreadsheets write it: 412000, 412.000, 412,000, 412K, 11,2 mila, 1.2M. Null when it could mean two things. */
export function parseCount(value: string): number | null {
  const text = value.trim().toLowerCase().replace(/\s/gu, ' ')
  if (/^\d+$/.test(text)) return Number(text)
  if (/^[1-9]\d{0,2}([., '’])\d{3}(?:\1\d{3})*$/.test(text)) return Number(text.replace(/\D/g, ''))
  const short = /^(\d+(?:[.,]\d{1,2})?) ?(k|mila|m|mln|b|mld)$/.exec(text)
  return short ? Math.round(Number(short[1]!.replace(',', '.')) * UNITS[short[2]!]!) : null
}

/** One Reel from what the operator typed or pasted, or the fields that cannot be read. An empty optional field is missing. */
export function readReel(cells: Partial<Record<ReelField, string>>): { reel: ReelInput } | { problems: ReelField[] } {
  const cell = (field: ReelField) => (cells[field] ?? '').trim()
  const count = (field: ReelField) => cell(field) === '' ? null : parseCount(cell(field)) ?? NaN
  const link = cell('permalink')
  const result = reelInput.safeParse({
    account: cell('account'), usualViews: count('usualViews'), views: count('views'), hook: cell('hook'), followers: count('followers'),
    permalink: link ? parsePermalink(link)?.permalink ?? link : null, publishedOn: cell('publishedOn') || null
  })
  return result.success ? { reel: result.data } : { problems: REEL_FIELDS.filter((field) => result.error.issues.some(({ path }) => path[0] === field)) }
}

/** The code in a link of reelInput: the same one opens under /p/ and /reel/. */
const codeOf = ({ permalink }: ReelInput) => permalink?.split('/')[4]
/** Two links decide on their own. Without both, the same account with the same opening line is the same Reel. */
export const sameReel = (a: ReelInput, b: ReelInput): boolean => a.permalink && b.permalink ? codeOf(a) === codeOf(b)
  : a.account === b.account && normalizeResearchText(a.hook) === normalizeResearchText(b.hook)

const HEADERS: Record<ReelField, readonly string[]> = {
  account: ['account', 'handle', 'username', 'profilo'],
  usualViews: ['usual views', 'median', 'median views', 'visualizzazioni abituali', 'mediana'],
  views: ['views', 'visualizzazioni'],
  hook: ['hook', 'opening line', 'opening', 'frase di apertura', 'apertura'],
  followers: ['followers', 'follower'],
  permalink: ['link', 'url', 'permalink'],
  publishedOn: ['date', 'published', 'published on', 'data', 'data di pubblicazione']
}
const fieldOf = (header: string) => REEL_FIELDS.find((field) => HEADERS[field].includes(normalizeResearchText(header.replaceAll('_', ' '))))

/** `line` counts from 1 in the pasted text. `problems` is empty for a line without columns to read: it has no tabs, or is above the names. */
export type PastedReel =
  | { line: number; kind: 'ready' | 'duplicate'; reel: ReelInput }
  | { line: number; kind: 'unreadable'; text: string; problems: ReelField[] }
export type PastedReels = {
  rows: PastedReel[]
  /** The lines with the names of the columns, as pasted. */
  headers: { line: number; text: string }[]
  /** A line of names that lacks a required column. Then no row is read: in the default order the followers could pass for the usual views. */
  incomplete?: { line: number; missing: ReelField[] }
  /** Columns with a name that is not known, or that repeats another. */
  ignored: string[]
}

/** A spreadsheet puts quotation marks around a cell with a line break or a quotation mark, and doubles the ones inside. A tab ends the cell, so that a stray quotation mark cannot take in the next rows. */
const CELL = /(?:"((?:[^"\t]|"")*)"(?=[\t\n]|$)|([^\t\n]*))(\t|\n|$)/g

function readCells(pasted: string): { text: string; line: number; cells: string[] }[] {
  const rows: { text: string; line: number; cells: string[] }[] = []
  let cells: string[] = []
  let start = 0
  let line = 1
  for (const { 0: whole, 1: quoted, 2: plain = '', 3: end = '', index } of pasted.matchAll(CELL)) {
    cells.push(quoted === undefined ? plain : quoted.replaceAll('""', '"').replace(/\s*\n\s*/g, ' '))
    if (end === '\t') continue
    const text = pasted.slice(start, index + whole.length - end.length)
    rows.push({ text, line, cells })
    start = index + whole.length
    line += text.split('\n').length
    cells = []
  }
  return rows.filter(({ text }) => text.trim())
}

/**
 * Rows copied from a spreadsheet. A line with two known names names the columns of the lines below it. Without one, the first line with
 * columns does when it holds no count at all: a Reel has at least its views. Without names the columns are REEL_FIELDS. `saved` are the
 * Reels the workspace already has.
 */
export function readPastedReels(pasted: string, saved: readonly ReelInput[]): PastedReels {
  const lines = readCells(pasted.replace(/\r\n?/g, '\n')).map((row) => ({ ...row, names: row.cells.map(fieldOf) }))
  const named = lines.filter(({ names }) => names.filter(Boolean).length > 1)
  const first = lines.find(({ cells }) => cells.length > 1)
  const headers = named.length ? named : first?.cells.every((cell) => parseCount(cell) === null) ? [first] : []
  const ignored = headers.flatMap(({ cells, names }) => cells.filter((cell, index) => cell.trim() && (!names[index] || names.indexOf(names[index]) !== index)))
  const [incomplete] = headers.map(({ line, names }) => ({ line, missing: REQUIRED_REEL_FIELDS.filter((field) => !names.includes(field)) })).filter(({ missing }) => missing.length)
  if (incomplete) return { rows: [], headers, incomplete, ignored }
  // ponytail: compares each row with every Reel, 32 ms for 500 rows of 9 accounts; key them by link and by opening if sheets of one account get long.
  const seen = [...saved]
  const rows = lines.filter((row) => !headers.includes(row)).map(({ text, line, cells }): PastedReel => {
    const columns = headers.length ? headers.findLast((header) => header.line < line)?.names : REEL_FIELDS
    if (!columns || cells.length === 1) return { line, kind: 'unreadable', text, problems: [] }
    const result = readReel(Object.fromEntries(columns.flatMap((field, index) => field && columns.indexOf(field) === index ? [[field, cells[index] ?? '']] : [])))
    if ('problems' in result) return { line, kind: 'unreadable', text, problems: result.problems }
    const { reel } = result
    if (seen.some((other) => sameReel(other, reel))) return { line, kind: 'duplicate', reel }
    seen.push(reel)
    return { line, kind: 'ready', reel }
  })
  return { rows, headers, ignored }
}

export type ReelBand = 'signal' | 'above' | 'normal'
export type RankedReel<Row extends ReelInput = CollectedReel> = Row & {
  usualViews: number
  /** Views divided by the usual views of the account, rounded down to a tenth: a Reel below 3 never shows as 3. */
  multiple: number
  band: ReelBand
}

/** Highest multiple first. A Reel without the usual views of its account is listed apart, and does not count for `enough`. */
export function rankReels<Row extends ReelInput>(reels: readonly Row[]): { ranked: RankedReel<Row>[]; unranked: Row[]; accounts: number; enough: boolean } {
  const exact = ({ views, usualViews }: RankedReel<Row>) => views / usualViews
  const ranked = reels.filter((reel): reel is Row & { usualViews: number } => reel.usualViews !== null).map((reel): RankedReel<Row> => {
    const times = reel.views / reel.usualViews
    return { ...reel, multiple: Math.floor(reel.views * 10 / reel.usualViews) / 10, band: times >= SIGNAL ? 'signal' : times < NORMAL ? 'normal' : 'above' }
  }).sort((a, b) => exact(b) - exact(a))
  const accounts = new Set(ranked.map(({ account }) => account)).size
  return { ranked, unranked: reels.filter(({ usualViews }) => usualViews === null), accounts, enough: ranked.length >= ENOUGH_REELS && accounts >= ENOUGH_ACCOUNTS }
}
