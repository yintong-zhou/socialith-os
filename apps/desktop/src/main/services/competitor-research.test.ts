import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openStore, type Store } from '../storage/store'
import { ensureWorkspace } from './drafts'
import { listComparisons, researchCompetitors } from './competitor-research'

const row = { name: 'Field Desk', relevance: 'direct', audience: 'Small teams', offer: 'Shift planning',
  evidence: 'The source describes shift handovers.', sourceUrl: 'https://example.test/guide' }
const migrations = join(import.meta.dirname, '../../../drizzle')
let folder: string
let store: Store
let workspace: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'socialith-comparison-'))
  store = openStore(folder, migrations)
  workspace = ensureWorkspace(store, 'Synthetic workspace').id
})
afterEach(() => { store.close(); rmSync(folder, { recursive: true, force: true }) })

function provider(answer: string, searched = true, status: 'completed' | 'cancelled' = 'completed') {
  const start = vi.fn<Parameters<typeof researchCompetitors>[1]['start']>(async (_id, request, _text, options) => {
    expect(request.tools).toEqual([])
    expect(request.prompt).toContain('Never correct, translate, complete or shorten it')
    expect(options?.structured).toMatchObject({ webSearch: true, outputSchema: { required: ['competitors'] } })
    if (searched) options?.structured?.onSearch?.(row.sourceUrl)
    options?.structured?.onAnswer(answer)
    return status
  })
  return { start }
}

it('retains a dated, deduplicated comparison only in its workspace across restarts and retries', async () => {
  const id = crypto.randomUUID()
  const other = ensureWorkspace(store, 'Other workspace').id
  const session = provider(JSON.stringify({ competitors: [row, { ...row, name: 'FIELD DESK' },
    { ...row, name: 'Unsafe', sourceUrl: 'https://name:password@example.test' }] }))
  const result = await researchCompetitors(store, session, id, workspace, ' Field work ', 'en')
  expect(result).toMatchObject({ status: 'completed', comparison: { id, niche: 'Field work', competitors: [{ ...row, sourceInSearchTrace: true }] } })
  store.close()
  store = openStore(folder, migrations)
  expect(listComparisons(store, other)).toEqual([])
  expect(listComparisons(store, workspace)).toHaveLength(1)
  expect(await researchCompetitors(store, session, id, workspace, 'Field work', 'en')).toEqual(result)
  expect(await researchCompetitors(store, session, id, other, 'Field work', 'en')).toEqual({ status: 'invalid_result' })
  expect(session.start).toHaveBeenCalledTimes(1)
})

it('keeps the first 20 valid rows when Codex returns more', async () => {
  const rows = Array.from({ length: 22 }, (_, index) => ({ ...row, name: `Desk ${index}` }))
  const result = await researchCompetitors(store, provider(JSON.stringify({ competitors: rows })), crypto.randomUUID(), workspace, 'Work', 'en')
  expect(result.status === 'completed' && result.comparison.competitors.map((c) => c.name)).toEqual(rows.slice(0, 20).map((r) => r.name))
})

it('drops rows with hidden characters, because later prompts read them', async () => {
  const rows = [{ ...row, name: 'Hidden \u202E name' }, { ...row, name: 'Two\nlines' }, { ...row, name: 'Hidden offer', offer: 'Guides\u{E0041}' }, row]
  const result = await researchCompetitors(store, provider(JSON.stringify({ competitors: rows })), crypto.randomUUID(), workspace, 'Work', 'en')
  expect(result.status === 'completed' && result.comparison.competitors.map(({ name }) => name)).toEqual([row.name])
})

it('does not save unsourced, malformed, empty or interrupted responses', async () => {
  const valid = JSON.stringify({ competitors: [row] })
  const cases = [
    [provider(valid, false), 'invalid_result'], [provider('unstructured'), 'invalid_result'],
    [provider('{"competitors":[]}'), 'no_results'], [provider(valid, true, 'cancelled'), 'cancelled']
  ] as const
  for (const [session, status] of cases) {
    expect(await researchCompetitors(store, session, crypto.randomUUID(), workspace, 'Work', 'en')).toEqual({ status })
  }
  expect(listComparisons(store, workspace)).toEqual([])
})
