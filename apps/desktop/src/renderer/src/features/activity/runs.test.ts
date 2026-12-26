import { describe, expect, it } from 'vitest'
import type { RunActivity, RunEntry, RunSource } from '../../../../shared/activity'
import {
  activeRuns, busyKind, currentStep, estimateLine, formatDuration, hostOf, mergeList, mergeUpdate, quietFor, stepGroups, type Runs
} from './runs'

const run = (id: string, over: Partial<RunActivity> = {}): RunActivity => ({
  id, kind: 'ideas', workspaceId: null, provider: 'codex', model: null, startedAt: 100, updatedAt: 100,
  entries: [{ step: 'preparing', at: 100 }], progress: null, typicalMs: null, outcome: null, endedAt: null, ...over
})
const ended = (id: string, at: number) => run(id, { outcome: 'completed', endedAt: at, updatedAt: at })
const codex: RunSource = { provider: 'codex', model: null }
const claude: RunSource = { provider: 'claude', model: 'synthetic' }

describe('mergeUpdate', () => {
  it('takes the updates in order and ignores an older one', () => {
    const later = run('a', { updatedAt: 300 })
    const runs = [run('a'), later].reduce<Runs>(mergeUpdate, [])
    expect(runs).toEqual([later])
    expect(mergeUpdate(runs, run('a', { updatedAt: 200 }))).toBe(runs)
  })
  it('lets the end win, also in the same millisecond, and never revives the run', () => {
    const runs = mergeUpdate([run('a')], ended('a', 100))
    expect(activeRuns(runs)).toEqual([])
    expect(mergeUpdate(runs, run('a', { updatedAt: 900 }))).toBe(runs)
  })
  it('keeps the latest ended runs, and every running one', () => {
    const runs = Array.from({ length: 30 }, (_, index) => ended(`e${index}`, 200 + index)).reduce<Runs>(mergeUpdate, [run('old')])
    expect(runs).toHaveLength(21)
    expect(runs[0]?.id).toBe('old')
    expect(runs.at(-1)?.id).toBe('e29')
  })
})

describe('mergeList', () => {
  it('adds what runs, but never replaces a newer update or revives an ended run', () => {
    const known = [run('a', { updatedAt: 300 }), ended('b', 300)]
    const list = [run('a', { updatedAt: 200 }), run('b', { updatedAt: 200 }), run('c')]
    expect(mergeList(known, list, 150)).toEqual([...known, run('c')])
    // Two steps can share a millisecond: the update already here is not older than the answer.
    const tie = [run('a', { entries: [{ step: 'thinking', at: 100 }] })]
    expect(mergeList(tie, [run('a')], 150)).toEqual(tie)
    expect(mergeList(known, [run('a', { updatedAt: 400 })], 150)[1]?.updatedAt).toBe(400)
  })
  it('drops a run that ended while the app was locked, not one that began after the request', () => {
    const known = [run('gone'), run('new', { startedAt: 500 }), ended('shown', 200)]
    expect(mergeList(known, [], 400).map(({ id }) => id)).toEqual(['new', 'shown'])
  })
})

describe('steps', () => {
  const entries: RunEntry[] = [
    { step: 'preparing', at: 0 }, { step: 'confirming', at: 10 },
    { step: 'starting', at: 30, source: codex }, { step: 'starting', at: 40, source: claude },
    { step: 'searching', at: 50, source: codex, query: 'synthetic' }, { step: 'searching', at: 60, source: codex, url: 'https://user@example.com/a?b=c' },
    { step: 'answering', at: 70, source: claude }, { step: 'finished', at: 90, source: claude }
  ]
  it('follows the model that still works, not the one that finished last', () => {
    expect(currentStep(entries)).toBe('searching')
    expect(currentStep([...entries, { step: 'finished', at: 95, source: codex }])).toBe('answering')
    expect(currentStep([])).toBe('preparing')
  })
  it('groups by model and measures each step within its own model', () => {
    expect(stepGroups(entries, 100)).toEqual([
      { source: undefined, finished: false, rows: [{ step: 'preparing', ms: 10, found: [] }, { step: 'confirming', ms: 20, found: [] }] },
      { source: codex, finished: false, rows: [{ step: 'starting', ms: 20, found: [] }, { step: 'searching', ms: 50, found: [
        { kind: 'query', text: 'synthetic' }, { kind: 'opened', text: 'example.com' }
      ] }] },
      { source: claude, finished: true, rows: [{ step: 'starting', ms: 30, found: [] }, { step: 'answering', ms: 20, found: [] }] }
    ])
  })
  it('names the work that holds a provider, until that model has finished', () => {
    const panel = run('panel', { kind: 'nicheBrief', provider: null, entries })
    expect(busyKind([run('later', { startedAt: 200 }), panel], 'codex')).toBe('nicheBrief')
    expect(busyKind([panel], 'claude')).toBeUndefined()
    expect(busyKind([ended('a', 200)], 'codex')).toBeUndefined()
  })
  it('shows only the host of a page', () => {
    expect(['https://example.com/a', 'javascript:alert(1)', 'not an address', ''].map(hostOf)).toEqual(['example.com', undefined, undefined, undefined])
  })
})

describe('time', () => {
  const waited: RunEntry[] = [{ step: 'preparing', at: 0 }, { step: 'confirming', at: 1000 }, { step: 'thinking', at: 90_000 }]
  it('compares the estimate with the work, without the wait for the operator', () => {
    const typical = run('a', { typicalMs: 20_000, entries: waited })
    expect(estimateLine(typical, 105_000)).toBe('typical')
    expect(estimateLine(typical, 110_000)).toBe('overTypical')
    expect(estimateLine(run('a'), 0)).toBe('noTypical')
    expect(estimateLine(run('a', { provider: null }), 0)).toBeUndefined()
    expect(estimateLine(run('a', { kind: 'render' }), 0)).toBeUndefined()
  })
  it('notices silence in whole minutes, never while the operator confirms', () => {
    expect(quietFor(run('a', { updatedAt: 0 }), 60_000)).toBe(0)
    expect(quietFor(run('a', { updatedAt: 0 }), 150_000)).toBe(120_000)
    expect(quietFor(run('a', { updatedAt: 0, entries: waited.slice(0, 2) }), 150_000)).toBe(0)
  })
  it('writes durations in the app language', () => {
    expect([300, 5000, 60_000, 83_900].map((ms) => formatDuration(ms, 'en-US'))).toEqual(['<1s', '5s', '1m', '1m 23s'])
    expect(formatDuration(83_900, 'it-IT')).toMatch(/^1.*23/)
  })
})
