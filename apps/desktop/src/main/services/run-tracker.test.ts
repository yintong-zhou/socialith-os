import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { stepTimes, type RunActivity, type RunMeta, type RunOutcome } from '../../shared/activity'
import { runHistory } from '../storage/schema'
import { openStore, type Store } from '../storage/store'
import { ensureWorkspace } from './drafts'
import { createRunTracker, statusOutcome } from './run-tracker'

let directory: string
let store: Store
let published: RunActivity[]

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] })
  directory = mkdtempSync(join(tmpdir(), 'socialith-runs-'))
  store = openStore(join(directory, 'store'), join(import.meta.dirname, '../../../drizzle'))
  published = []
})
afterEach(() => {
  vi.useRealTimers()
  if (store.client.isOpen) store.close()
  rmSync(directory, { recursive: true, force: true })
})

const tracker = () => createRunTracker({ store, publish: (activity) => published.push(activity) })
const meta = (over: Partial<RunMeta> = {}): RunMeta =>
  ({ id: crypto.randomUUID(), kind: 'ideas', workspaceId: null, provider: 'claude', model: 'opus', ...over })
const as = (outcome: RunOutcome) => ({ outcome: () => outcome })
const wait = (ms: number) => vi.setSystemTime(Date.now() + ms)

it('publishes the steps in order, cleans the text of the AI and keeps none of it in the history', async () => {
  const runs = tracker()
  await runs.track(meta({ id: '00000000-0000-4000-8000-000000000001' }), async (report) => {
    wait(1000); report('thinking')
    wait(2000); report('searching', { query: 'synthetic\u202E\nquery' })
    wait(500); report('searching', { url: 'https://example.com/page' })
    wait(3000); report('answering')
    wait(100)
  }, as('completed'))

  const last = published.at(-1)!
  expect(last.entries.map(({ step }) => step)).toEqual(['preparing', 'thinking', 'searching', 'searching', 'answering'])
  expect(last.entries[2]!.query).toBe('synthetic query')
  expect(last).toMatchObject({ outcome: 'completed', endedAt: Date.now() })
  // Snapshots are copies: an earlier one does not change under the listener.
  expect(published[0]!.entries).toHaveLength(1)

  const [row] = store.db.select().from(runHistory).all()
  expect(row).toMatchObject({ kind: 'ideas', outcome: 'completed', durationMs: 6600, steps: [
    { step: 'preparing', ms: 1000 }, { step: 'thinking', ms: 2000 }, { step: 'searching', ms: 3500 }, { step: 'answering', ms: 100 }
  ] })
  expect(JSON.stringify(row)).not.toMatch(/synthetic|example\.com/)
})

it('keeps which skills the prompt followed, and tells none from not recorded', async () => {
  const runs = tracker()
  for (const skills of [['ig-caption', 'ig-human'], [], null]) { await runs.track(meta({ skills }), async () => {}, as('completed')); wait(1) }
  await runs.track(meta(), async () => {}, as('completed'))
  expect(published[0]!.skills).toEqual(['ig-caption', 'ig-human'])
  expect(runs.list(null).recent.map(({ skills }) => skills)).toEqual([null, null, [], ['ig-caption', 'ig-human']])
})

it('sends progress once per percent and clears it when the next step begins', async () => {
  await tracker().track(meta({ kind: 'render', provider: null, model: null }), async (report) => {
    for (let done = 0; done <= 1000; done += 1) report('rendering', { done, total: 1000 })
    report('encoding')
  }, as('completed'))
  const rendering = published.filter(({ entries, progress }) => entries.at(-1)!.step === 'rendering' && progress)
  expect(rendering).toHaveLength(101)
  expect(rendering.at(-1)!.progress).toEqual({ done: 1000, total: 1000 })
  expect(published.at(-1)!.progress).toBeNull()
})

it('drops old steps of a long run, never the current one of a model', async () => {
  const [codex, claude] = [{ provider: 'codex', model: null }, { provider: 'claude', model: 'opus' }] as const
  await tracker().track(meta({ provider: null, model: null }), async (report) => {
    report('thinking', { source: codex })
    for (let page = 0; page < 28; page += 1) report('searching', { url: `https://example.com/${page}`, source: claude })
    report('finished', { source: codex })
    for (let page = 28; page < 100; page += 1) report('searching', { url: `https://example.com/${page}`, source: claude })
  }, as('completed'))
  const { entries } = published.at(-1)!
  expect(entries).toHaveLength(60)
  expect(entries.findLast(({ source }) => source?.provider === 'codex')?.step).toBe('finished')
  expect(entries.at(-1)!.url).toBe('https://example.com/99')
})

it('passes on signs of life of a repeated step, at most one per second', async () => {
  await tracker().track(meta(), async (report) => {
    report('answering')
    const before = published.length
    for (let piece = 0; piece < 30; piece += 1) { wait(100); report('answering') }
    expect(published).toHaveLength(before + 3)
    expect(published.at(-1)).toMatchObject({ updatedAt: Date.now(), entries: [{ step: 'preparing' }, { step: 'answering' }] })
  }, as('completed'))
})

it('keeps working when nobody can receive the updates', async () => {
  const runs = createRunTracker({ store, publish: () => { throw new Error('Object has been destroyed') } })
  await expect(runs.track(meta(), async (report) => { report('thinking'); return 'result' }, as('completed'))).resolves.toBe('result')
  expect(runs.list(null)).toMatchObject({ active: [], recent: [{ outcome: 'completed' }] })
})

it('aborts the signal on cancel and records work that threw as cancelled', async () => {
  const runs = tracker()
  const run = meta({ kind: 'render', provider: null, model: null })
  const work = runs.track(run, (_, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('stopped')))), as('completed'))
  expect(runs.list(null).active.map(({ id }) => id)).toEqual([run.id])
  await expect(runs.track(run, async () => undefined, as('completed'))).rejects.toThrow('Duplicate request')
  runs.cancel(run.id)
  await expect(work).rejects.toThrow('stopped')
  expect(runs.list(null)).toMatchObject({ active: [], recent: [{ id: run.id, outcome: 'cancelled' }] })
  expect(() => runs.cancel(run.id)).not.toThrow()
})

it('estimates only from enough completed runs of the same kind and model', async () => {
  const runs = tracker()
  // The operator took ten seconds to confirm each time: that says nothing about the next run.
  const take = (ms: number, outcome: RunOutcome, over?: Partial<RunMeta>) => runs.track(meta(over), async (report) => {
    report('confirming'); wait(10_000)
    report('thinking'); wait(ms)
  }, as(outcome))
  await take(1000, 'completed')
  await take(3000, 'completed')
  await take(90_000, 'failed')
  await take(90_000, 'completed', { model: 'sonnet' })
  await take(2000, 'completed')
  expect(published.at(-1)!.typicalMs).toBeNull()
  await take(1, 'completed')
  expect(published.at(-1)!.typicalMs).toBe(2000)
})

it('keeps the history of a workspace apart and leaves out work that never began', async () => {
  const runs = tracker()
  const [a, b] = ['A', 'B'].map((name) => ensureWorkspace(store, name).id)
  const done = async (workspaceId: string | null, outcome: RunOutcome = 'completed') => {
    const run = meta({ workspaceId })
    await runs.track(run, async () => wait(10), as(outcome))
    return run.id
  }
  const [ofA, ofB, ofProfile] = [await done(a!), await done(b!), await done(null)]
  await done(a!, 'refused')
  expect(runs.list(a!).recent.map(({ id }) => id)).toEqual([ofProfile, ofA])
  expect(runs.list(b!).recent.map(({ id }) => id)).toEqual([ofProfile, ofB])
  expect(runs.list(null).recent.map(({ id }) => id)).toEqual([ofProfile])
})

it('keeps a refusal in the history once a model was asked', async () => {
  const runs = tracker()
  await runs.track(meta(), async (report) => { report('starting') }, as('refused'))
  expect(runs.list(null).recent).toEqual([])
  await runs.track(meta({ provider: null, model: null }), async (report) => {
    report('thinking', { source: { provider: 'openrouter', model: 'vendor/model' } })
  }, as('refused'))
  expect(published.at(-1)!.outcome).toBe('failed')
  expect(runs.list(null).recent).toMatchObject([{ outcome: 'failed' }])
})

it('never fails the work because of the history', async () => {
  await expect(tracker().track(meta(), async () => { store.close(); return 'result' }, as('completed'))).resolves.toBe('result')
})

it('reads the outcome from a provider status', () => {
  expect(['completed', 'no_results', 'cancelled', 'timed_out', 'busy', 'configuration_rejected', 'failed', 'invalid_result'].map(statusOutcome))
    .toEqual(['completed', 'completed', 'cancelled', 'timed_out', 'refused', 'refused', 'failed', 'failed'])
})

it('gives overlapping steps the time once', () => {
  expect(stepTimes([{ step: 'thinking', at: 0 }, { step: 'finished', at: 10 }], 100)).toEqual([{ step: 'thinking', ms: 100 }])
  expect(stepTimes([{ step: 'thinking', at: 0 }, { step: 'searching', at: 10 }, { step: 'thinking', at: 30 }], 100))
    .toEqual([{ step: 'thinking', ms: 80 }, { step: 'searching', ms: 20 }])
})
