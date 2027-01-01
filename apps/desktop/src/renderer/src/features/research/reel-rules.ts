import { REEL_FIELDS, type PastedReels, type ReelField, type ReelInput } from '../../../../shared/reels'

/** What the form shows. A missing figure is an empty field, and a zero stays a zero. */
export const reelCells = (reel?: ReelInput): Record<ReelField, string> =>
  Object.fromEntries(REEL_FIELDS.map((field) => [field, String(reel?.[field] ?? '')])) as Record<ReelField, string>

/** The lines to correct, once the others are saved, under the names of their columns: without them they would be read in another order. */
export function remainingPaste({ headers, rows }: PastedReels): string {
  const left = rows.filter((row) => row.kind === 'unreadable')
  return left.length ? [...headers, ...left].toSorted((a, b) => a.line - b.line).map(({ text }) => text).join('\n') : ''
}

/** The picked Reels that are still in the ranking. */
export const keptPicks = (picked: readonly string[], ranked: readonly { id: string }[]): string[] =>
  picked.filter((id) => ranked.some((reel) => reel.id === id))
