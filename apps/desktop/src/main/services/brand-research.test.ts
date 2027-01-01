// YIN-5: brand research of the local profile. No workspace exists in these tests and the CLI session is a mock.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { uncheckedLookups, type BrandReview } from '../../shared/brand'
import { workspaces } from '../storage/schema'
import { openStore, type Store } from '../storage/store'
import { listBrandChecks, researchBrand, saveBrandReview } from './brand-research'

const product = { name: 'Field Desk', relevance: 'direct', kind: 'open_source', audience: 'Small teams', offer: 'Shift planning',
  evidence: 'The source describes shift handovers.', sourceUrl: 'https://example.test/guide' }
const similar = { name: 'Fieldly', usedFor: 'Route planning', evidence: 'The page names the product.', sourceUrl: 'https://example.test/fieldly' }
const input = { name: 'Fieldli', description: 'Plans shifts' }
const migrations = join(import.meta.dirname, '../../../drizzle')
let folder: string
let store: Store
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'socialith-brand-'))
  store = openStore(folder, migrations)
})
afterEach(() => { vi.restoreAllMocks(); store.close(); rmSync(folder, { recursive: true, force: true }) })

const answerOf = (competitors: object[], similarNames: object[]) => JSON.stringify({ competitors, similarNames })

function provider(answer: string, { searches = [product.sourceUrl] as (string | undefined)[], status = 'completed' as 'completed' | 'cancelled' } = {}) {
  const start = vi.fn<Parameters<typeof researchBrand>[1]['start']>(async (_id, request, _text, options) => {
    expect(request).not.toHaveProperty('workspaceId')
    expect(request.tools).toEqual([])
    expect(request.prompt).toContain('Never correct, translate, complete or shorten it')
    expect(options?.structured).toMatchObject({ webSearch: true, outputSchema: { required: ['competitors', 'similarNames'] } })
    for (const page of searches) options?.structured?.onSearch?.(page)
    options?.structured?.onAnswer(answer)
    return status
  })
  return { start }
}
const run = (session: ReturnType<typeof provider>, id: string = crypto.randomUUID(), brand = input) => researchBrand(store, session, id, brand, 'en')

it('saves valid, deduplicated rows without a workspace, survives a reopen and replays the same turn', async () => {
  const id = crypto.randomUUID()
  const session = provider(answerOf(
    [product, { ...product, name: ' FIELD  DESK ' }, { ...product, name: 'Unsafe', sourceUrl: 'https://name:password@example.test' },
      { ...product, name: 'Local', sourceUrl: 'https://127.0.0.1/' }, { ...product, name: 'Long', offer: 'x'.repeat(1001) }],
    [similar, { ...similar, name: 'Insecure', sourceUrl: 'http://example.test' }]
  ))
  const result = await run(session, id, { ...input, name: ' Fieldli ' })
  expect(result).toEqual({ status: 'completed', check: {
    id, ...input, createdAt: expect.any(Number),
    competitors: [{ ...product, sourceInSearchTrace: true }], similarNames: [{ ...similar, sourceInSearchTrace: false }],
    lookups: uncheckedLookups(), decision: 'undecided', decisionNote: '', decidedAt: null
  } })
  store.close()
  store = openStore(folder, migrations)
  expect(store.db.select().from(workspaces).all()).toEqual([])
  expect(result).toEqual({ status: 'completed', check: listBrandChecks(store)[0] })
  expect(await run(session, id)).toEqual(result)
  expect(await run(session, id, { ...input, description: 'Something else' })).toEqual({ status: 'invalid_result' })
  expect(session.start).toHaveBeenCalledTimes(1)
})

it('keeps the first 20 rows of each list', async () => {
  const many = <Row extends object>(row: Row) => Array.from({ length: 22 }, (_, index) => ({ ...row, name: `Desk ${index}` }))
  const result = await run(provider(answerOf(many(product), many(similar))))
  if (result.status !== 'completed') throw new Error(result.status)
  for (const list of [result.check.competitors, result.check.similarNames]) {
    expect(list.map(({ name }) => name)).toEqual(many({}).slice(0, 20).map(({ name }) => name))
  }
})

it('keeps two similar names that belong to different products', async () => {
  const other = { ...similar, name: 'FIELDLY', sourceUrl: 'https://example.test/other' }
  const result = await run(provider(answerOf([], [similar, other, { ...similar }])))
  expect(result.status === 'completed' && result.check.similarNames.map(({ sourceUrl }) => sourceUrl)).toEqual([similar.sourceUrl, other.sourceUrl])
})

it('saves empty lists after a search, also when the search opened no page', async () => {
  expect(await run(provider(answerOf([], []), { searches: [undefined] })))
    .toMatchObject({ status: 'completed', check: { competitors: [], similarNames: [] } })
  expect(listBrandChecks(store)).toHaveLength(1)
})

it('saves nothing without a search, for an unusable answer or list, or when cancelled', async () => {
  const invalid = { ...similar, sourceUrl: 'nowhere' }
  const cases = [
    [provider(answerOf([], []), { searches: [] }), 'invalid_result'], [provider('unstructured'), 'invalid_result'],
    [provider('{"competitors":[]}'), 'invalid_result'], [provider(answerOf([product], [invalid])), 'invalid_result'],
    [provider(answerOf([{ ...product, kind: 'unknown' }], [similar])), 'invalid_result'],
    [provider(answerOf([product], [similar]), { status: 'cancelled' }), 'cancelled']
  ] as const
  for (const [session, status] of cases) expect(await run(session)).toEqual({ status })
  expect(listBrandChecks(store)).toEqual([])
})

it('lists the newest check first and dates only a changed decision', async () => {
  const now = vi.spyOn(Date, 'now')
  const ids = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002']
  for (const [index, id] of ids.entries()) {
    now.mockReturnValue(index === 0 ? 2000 : 1000)
    await run(provider(answerOf([product], [similar])), id)
  }
  expect(listBrandChecks(store).map(({ id }) => id)).toEqual(ids)

  const id = ids[0]!
  const save = (time: number, review: Partial<BrandReview>) => {
    now.mockReturnValue(time)
    return saveBrandReview(store, id, { lookups: uncheckedLookups(), decision: 'undecided', decisionNote: '', ...review })
  }
  const lookups = { ...uncheckedLookups(), domain: 'conflict' as const }
  expect(save(3000, { lookups })).toMatchObject({ lookups, decision: 'undecided', decidedAt: null })
  expect(save(4000, { decision: 'go' }).decidedAt).toBe(4000)
  expect(save(5000, { decision: 'go', lookups, decisionNote: ' Checked ' })).toMatchObject({ lookups, decisionNote: 'Checked', decidedAt: 4000 })
  expect(save(6000, { decision: 'no_go' }).decidedAt).toBe(6000)
  expect(save(7000, {}).decidedAt).toBeNull()
  expect(listBrandChecks(store)[1]).toMatchObject({ decision: 'undecided', lookups: uncheckedLookups() })
})

it('refuses a review of an unknown check or with missing lookups', async () => {
  const review: BrandReview = { lookups: uncheckedLookups(), decision: 'go', decisionNote: '' }
  expect(() => saveBrandReview(store, crypto.randomUUID(), review)).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }))
  const id = crypto.randomUUID()
  await run(provider(answerOf([], [])), id)
  expect(() => saveBrandReview(store, id, { ...review, lookups: {} as never })).toThrow()
  expect(listBrandChecks(store)[0]).toMatchObject({ decision: 'undecided' })
})
