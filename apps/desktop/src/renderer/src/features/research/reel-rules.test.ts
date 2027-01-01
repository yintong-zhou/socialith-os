import { expect, it } from 'vitest'
import { REEL_FIELDS, readPastedReels, readReel, type ReelInput } from '../../../../shared/reels'
import { en } from '../../i18n/en'
import { it as italian } from '../../i18n/it'
import { keptPicks, reelCells, remainingPaste } from './reel-rules'

const full: ReelInput = {
  account: 'harbour.notes', usualViews: 11_000, views: 412_000, hook: 'Nobody tells you this', followers: 48_000,
  permalink: 'https://www.instagram.com/reel/Synthetic01/', publishedOn: '2027-01-02'
}

it('fills the form with what it can read back, and tells a zero from a missing figure', () => {
  const sparse: ReelInput = { ...full, usualViews: null, views: 0, followers: null, permalink: null, publishedOn: null }
  for (const reel of [full, sparse]) expect(readReel(reelCells(reel))).toEqual({ reel })
  expect([reelCells(sparse).views, reelCells(sparse).followers]).toEqual(['0', ''])
  expect(new Set(Object.values(reelCells()))).toEqual(new Set(['']))
})

it('names the columns with words that a pasted header accepts, in both languages', () => {
  const columns = REEL_FIELDS.toReversed()
  for (const { reels: { fields } } of [en, italian]) {
    const pasted = [columns.map((field) => fields[field]), columns.map((field) => reelCells(full)[field])].map((cells) => cells.join('\t')).join('\n')
    expect(readPastedReels(pasted, [])).toMatchObject({ rows: [{ line: 2, kind: 'ready', reel: full }], ignored: [] })
  }
})

it('keeps the lines to correct with the names of their columns, and nothing when every line was read', () => {
  const pasted = ['Total\t3', 'views\taccount\thook', '10\tharbour.notes\tOne', 'many\tquay\tTwo', '10\tharbour.notes\tone', '', '10\ta b\t"On two', 'lines"', 'no columns'].join('\r\n')
  const read = readPastedReels(pasted, [])
  expect(read.rows.map(({ kind }) => kind)).toEqual(['unreadable', 'ready', 'unreadable', 'duplicate', 'unreadable', 'unreadable'])
  const left = remainingPaste(read)
  expect(left).toBe('Total\t3\nviews\taccount\thook\nmany\tquay\tTwo\n10\ta b\t"On two\nlines"\nno columns')
  expect(readPastedReels(left.replace('many', '20'), []).rows[1]).toMatchObject({ line: 3, kind: 'ready', reel: { account: 'quay', views: 20 } })
  expect(remainingPaste(readPastedReels('harbour.notes\t\t10\tOne', []))).toBe('')
})

it('drops a picked Reel that left the ranking', () => {
  expect(keptPicks(['b', 'gone', 'a'], [{ id: 'a' }, { id: 'b' }, { id: 'c' }])).toEqual(['b', 'a'])
})
