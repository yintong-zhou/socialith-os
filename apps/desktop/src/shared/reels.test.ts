import { expect, it } from 'vitest'
import { parseCount, rankReels, readPastedReels, readReel, type ReelInput } from './reels'

const reel: ReelInput = { account: 'harbour.notes', usualViews: 11_000, views: 412_000, hook: 'Nobody tells you this', followers: null, permalink: null, publishedOn: null }
const link = 'https://www.instagram.com/reel/Synthetic01/'

it('reads the counts of Instagram and of a spreadsheet, and refuses one that could mean two things', () => {
  const counts = {
    '0': 0, '412000': 412_000, '412.000': 412_000, '412,000': 412_000, '1.234.567': 1_234_567, "412'000": 412_000, '412\u00A0000': 412_000, ' 12 ': 12,
    '412K': 412_000, '11,2K': 11_200, '11.2 k': 11_200, '11,2\u00A0mila': 11_200, '1,2 Mln': 1_200_000, '1.25M': 1_250_000, '2 Mld': 2_000_000_000
  }
  for (const [text, count] of Object.entries(counts)) expect([text, parseCount(text)]).toEqual([text, count])
  for (const text of ['', '11,2', '1.2', '1.234K', '1.234,567', '1,23,456', '0.123', '-5', '12 views', '1e5', '~400K', '٣']) expect([text, parseCount(text)]).toEqual([text, null])
})

it('reads one Reel, keeps a missing figure missing and names the fields it cannot read', () => {
  expect(readReel({ account: ' @Harbour.Notes ', usualViews: '11K', views: '412.000', hook: ' Nobody tells you this ' })).toEqual({ reel })
  expect(readReel({ account: 'a', views: '0', hook: 'Hi', usualViews: '', followers: '48K', permalink: 'https://instagram.com/a/reels/Synthetic01/?igsh=x', publishedOn: '2027-01-02' }))
    .toEqual({ reel: { account: 'a', usualViews: null, views: 0, hook: 'Hi', followers: 48_000, permalink: link, publishedOn: '2027-01-02' } })
  expect(readReel({})).toEqual({ problems: ['account', 'views', 'hook'] })
  expect(readReel({ account: 'a b', usualViews: '0', views: '1.2', hook: 'Hidden \u202E text', followers: 'many', permalink: 'https://example.test/reel/Synthetic01/', publishedOn: '02/01/2027' }))
    .toEqual({ problems: ['account', 'usualViews', 'views', 'hook', 'followers', 'permalink', 'publishedOn'] })
})

it('reads pasted rows in the documented order, and keeps the unreadable and the repeated ones in sight', () => {
  const { rows, headers } = readPastedReels(['', '@harbour.notes\t11K\t412K\tNobody tells you this', 'quay\t\t900\t"He said ""stop"" twice"', 'quay\t900\tmany\tHi\t\tnope', 'no columns here',
    'HARBOUR.NOTES\t12K\t500K\tnobody  tells you THIS', `dock\t10\t20\tHi\t\t${link}`, `dock\t10\t20\tOther words\t\t${link}`].join('\r\n'), [{ ...reel, account: 'quay', hook: 'He said "stop" twice' }])
  expect(rows.map((row) => [row.line, row.kind, row.kind === 'unreadable' ? row.problems : row.reel.hook])).toEqual([
    [2, 'ready', 'Nobody tells you this'], [3, 'duplicate', 'He said "stop" twice'], [4, 'unreadable', ['views', 'permalink']], [5, 'unreadable', []],
    [6, 'duplicate', 'nobody  tells you THIS'], [7, 'ready', 'Hi'], [8, 'duplicate', 'Other words']
  ])
  expect(rows[0]).toMatchObject({ reel })
  expect(headers).toEqual([])
})

it('follows the names of the columns, in the order of the skill too, and ignores the others', () => {
  const rows = [{ line: 2, kind: 'ready', reel: { ...reel, followers: 48_000 } }]
  const names = 'account\tfollowers\tmedian_views\tviews\thook'
  expect(readPastedReels(names + '\n@harbour.notes\t48000\t11000\t412000\tNobody tells you this', [])).toMatchObject({ rows, headers: [{ line: 1, text: names }], ignored: [] })
  expect(readPastedReels('Frase di apertura\tCTA\tVisualizzazioni\tAccount\tVisualizzazioni abituali\tFollower\tViews\nNobody tells you this\tFollow\t412.000\tharbour.notes\t11 mila\t48 mila\t1', [])).toMatchObject({ rows, ignored: ['CTA', 'Views'] })
  // Followers never become the usual views.
  expect(readPastedReels('account\tfollowers\tviews\thook\nharbour.notes\t48000\t412000\tNobody tells you this', [])).toMatchObject({ rows: [{ reel: { usualViews: null, followers: 48_000 } }] })
  expect(readPastedReels(' \n', [])).toEqual({ rows: [], headers: [], ignored: [] })
  expect(readPastedReels('a\t\t1\t"No" is a full "sentence"', [])).toMatchObject({ rows: [{ reel: { hook: '"No" is a full "sentence"' } }] })
})

it('reads no row under names that lack a required column, so that no figure takes the place of another', () => {
  const row = '\nquay\t48000\t412000\tNobody tells you this'
  const missing = (first: string) => { const pasted = readPastedReels(first + row, []); return [pasted.rows.length, pasted.incomplete] }
  expect(missing('account\tfollowers\tplays\thook')).toEqual([0, { line: 1, missing: ['views'] }])
  expect(missing('profile\tfans\tplays\ttext')).toEqual([0, { line: 1, missing: ['account', 'views', 'hook'] }])
  // What stands above the names is never read in the default order: a title, a total, or a Reel.
  const names = 'account\tfollowers\tviews\thook'
  for (const above of ['My Reels', 'My Reels\t\t\t', 'Reels collected\t40\t\t', 'dock\t11000\t412000\tHi']) {
    expect(readPastedReels(above + '\n' + names + row, []).rows).toEqual([{ line: 1, kind: 'unreadable', text: above, problems: [] }, { line: 3, kind: 'ready', reel: { ...reel, account: 'quay', usualViews: null, followers: 48_000 } }])
  }
  // Two tables at once: each row follows the names above it.
  const two = 'account\tusual views\tviews\thook\ndock\t10\t20\tHi\n'
  expect(readPastedReels(two + names + row, []).rows).toMatchObject([{ line: 2, reel: { usualViews: 10, followers: null } }, { line: 4, reel: { usualViews: null, followers: 48_000 } }])
  expect(missing(two + 'account\tfollowers\tplays')).toEqual([0, { line: 3, missing: ['views', 'hook'] }])
  // A first Reel with an unreadable figure is still a Reel.
  expect(readPastedReels('link\t11000\tmany\tHi' + row, []).rows.map(({ kind }) => kind)).toEqual(['unreadable', 'ready'])
})

it('reads a cell with line breaks as one line, and a stray quotation mark takes in no other row', () => {
  const pasted = ['quay\t10\t20\t"Nobody ""ever"" tells you', '', ' this"\t48000', 'quay\t10\tmany\t"Two', 'lines"', 'dock\t10\t20\t"Stop', 'dock\t10\t20\tthere"', 'dock\t10\t20\tLast'].join('\r\n')
  expect(readPastedReels(pasted, []).rows).toMatchObject([
    { line: 1, reel: { hook: 'Nobody "ever" tells you this', followers: 48_000 } }, { line: 4, kind: 'unreadable', text: 'quay\t10\tmany\t"Two\nlines"', problems: ['views'] },
    { line: 6, reel: { hook: '"Stop' } }, { line: 7, reel: { hook: 'there"' } }, { line: 8, reel: { hook: 'Last' } }
  ])
})

it('tells two Reels with the same opening apart by their links', () => {
  const other = 'https://www.instagram.com/reel/Synthetic02/'
  const kinds = (permalink: string | null, pasted: string) => readPastedReels(`harbour.notes\t\t1\tNobody tells you this\t\t${pasted}`, [{ ...reel, permalink }]).rows.map(({ kind }) => kind)
  expect([kinds(link, other), kinds(link, ''), kinds(null, other), kinds(link, link), kinds(link, link.replace('/reel/', '/p/'))]).toEqual([['ready'], ['duplicate'], ['duplicate'], ['duplicate'], ['duplicate']])
})

it('ranks by the multiple over the usual views, and lists apart what has none', () => {
  const row = (account: string, views: number, usualViews: number | null) => ({ ...reel, account, views, usualViews, followers: 10 })
  const { ranked, unranked, accounts } = rankReels([row('big', 400_000, 2_000_000), row('unknown', 9_000_000, null), row('edge', 2_999, 1_000), row('small', 400_000, 4_000), row('edge', 3_000, 1_000), row('low', 1_499, 1_000), row('low', 1_500, 1_000), row('zero', 0, 5)])
  expect(ranked.map(({ account, multiple, band }) => [account, multiple, band])).toEqual([
    ['small', 100, 'signal'], ['edge', 3, 'signal'], ['edge', 2.9, 'above'], ['low', 1.5, 'above'], ['low', 1.4, 'normal'], ['big', 0.2, 'normal'], ['zero', 0, 'normal']
  ])
  expect([unranked.map(({ account }) => account), accounts]).toEqual([['unknown'], 5])
})

it('needs 40 ranked Reels and 6 accounts to stop warning', () => {
  const sample = (reels: number, accounts: number, usualViews: number | null = 1) =>
    Array.from({ length: reels }, (_, index) => ({ ...reel, account: `account${index % accounts}`, usualViews }))
  expect([sample(40, 6), sample(39, 6), sample(40, 5), [...sample(39, 6), ...sample(5, 5, null)], []].map((rows) => rankReels(rows).enough)).toEqual([true, false, false, false, false])
})
