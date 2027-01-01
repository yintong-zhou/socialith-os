// YIN-86: Reels the operator collects by hand. shared/reels.test.ts covers the reading and the ranking.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { IPC } from '../../shared/ipc'
import { MAX_ADDED_REELS, type CollectedReel, type ReelInput } from '../../shared/reels'
import { registerResearch } from '../research-ipc'
import { openStore, type Store } from '../storage/store'
import { ensureWorkspace } from './drafts'
import { addReels, deleteAccountReels, deleteReel, listReels, updateReel } from './reels'

const reel: ReelInput = { account: 'harbour.notes', usualViews: 11_000, views: 412_000, hook: 'Nobody tells you this', followers: null, permalink: null, publishedOn: null }
const other: ReelInput = { account: 'quay', usualViews: null, views: 900, hook: 'Pack one lens', followers: 48_000, permalink: 'https://www.instagram.com/reel/Synthetic01/', publishedOn: '2027-01-02' }
const notFound = expect.objectContaining({ code: 'NOT_FOUND' })
const start = Date.parse('2027-01-19T08:30:00Z')
let folder: string
let store: Store
let workspace: string
let foreign: string

beforeEach(() => {
  vi.useFakeTimers({ now: start, toFake: ['Date'] })
  folder = mkdtempSync(join(tmpdir(), 'socialith-reels-'))
  store = openStore(folder, join(import.meta.dirname, '../../../drizzle'))
  workspace = ensureWorkspace(store, 'Synthetic workspace').id
  foreign = ensureWorkspace(store, 'Other workspace').id
})
afterEach(() => { vi.useRealTimers(); store.close(); rmSync(folder, { recursive: true, force: true }) })

const hooks = (reels: CollectedReel[]) => reels.map(({ hook }) => hook)
const addOne = (input: ReelInput, target = workspace) => addReels(store, target, [input]).reels.find(({ hook }) => hook === input.hook)!

it('lists the Reels of the workspace only, newest first', () => {
  expect(addReels(store, workspace, [reel])).toEqual({ added: 1, reels: [{ ...reel, id: expect.any(String), enteredAt: start }] })
  vi.setSystemTime(start + 1)
  const { reels } = addReels(store, workspace, [other, ...Array.from({ length: 9 }, (_, index) => ({ ...reel, hook: `Opening ${index}` }))])
  expect(reels.map(({ enteredAt }) => enteredAt)).toEqual([...Array<number>(10).fill(start + 1), start])
  const ids = reels.slice(0, 10).map(({ id }) => id)
  expect(ids).toEqual([...ids].sort().reverse())
  expect(reels).toContainEqual({ ...other, id: expect.any(String), enteredAt: start + 1 })
  expect(listReels(store, workspace)).toEqual(reels)
  expect(listReels(store, foreign)).toEqual([])
  expect(() => listReels(store, crypto.randomUUID())).toThrow(notFound)
})

it('leaves out a Reel it already has or that the same call repeats, and keeps the saved figures', () => {
  addReels(store, workspace, [reel])
  const again = { ...reel, hook: 'NOBODY  tells you this', views: 1 }
  const { added, reels } = addReels(store, workspace, [again, other, { ...other, hook: 'Other words' }, { ...other, permalink: null }])
  expect([added, hooks(reels).sort()]).toEqual([1, ['Nobody tells you this', 'Pack one lens']])
  expect(reels).toContainEqual(expect.objectContaining({ hook: reel.hook, views: 412_000 }))
  expect(addReels(store, workspace, [again])).toEqual({ added: 0, reels })
  expect(addReels(store, workspace, [])).toEqual({ added: 0, reels })
  // Workspaces are independent.
  expect(addReels(store, foreign, [reel]).added).toBe(1)
})

it('adds all the Reels of a call or none', () => {
  const rows = (length: number) => Array.from({ length }, (_, index) => ({ ...reel, hook: `Opening ${index}` }))
  expect(() => addReels(store, workspace, [reel, { ...other, usualViews: 0 }])).toThrow()
  expect(() => addReels(store, workspace, rows(MAX_ADDED_REELS + 1))).toThrow()
  expect(() => addReels(store, crypto.randomUUID(), [reel])).toThrow(notFound)
  // A write that fails halfway.
  store.client.exec("CREATE TRIGGER broken BEFORE INSERT ON collected_reels WHEN NEW.account = 'quay' BEGIN SELECT RAISE(ABORT, 'Synthetic'); END")
  expect(() => addReels(store, workspace, [reel, other])).toThrow()
  expect(listReels(store, workspace)).toEqual([])
  expect(addReels(store, workspace, rows(MAX_ADDED_REELS)).added).toBe(MAX_ADDED_REELS)
})

it('moves the date, and the Reel to the top, only when a figure changes', () => {
  const { id } = addOne(reel)
  let time = start
  const update = (change: Partial<ReelInput>) => {
    vi.setSystemTime(++time)
    const result = updateReel(store, workspace, id, { ...reel, ...change })
    return result.kind === 'saved' ? result.reels : result
  }
  const text = { account: 'quay', hook: 'Corrected', permalink: other.permalink, publishedOn: '2027-01-03' }
  expect(update(text)).toEqual([{ ...reel, ...text, id, enteredAt: start }])
  for (const figure of [{ views: 0 }, { usualViews: null }, { followers: 5 }]) {
    expect(update(figure)).toEqual([{ ...reel, ...figure, id, enteredAt: time }])
    update({})
  }
  addOne(other)
  expect(update({ views: 1 })).toMatchObject([{ id, enteredAt: time }, { hook: other.hook }])
})

it('refuses an update that repeats another Reel of the workspace, or a Reel that is not there', () => {
  const { id } = addOne(reel)
  const second = addOne(other)
  const theirs = addOne({ ...reel, hook: 'Foreign' }, foreign)
  const before = listReels(store, workspace)
  expect(updateReel(store, workspace, id, { ...other, permalink: null })).toEqual({ kind: 'duplicate' })
  expect(updateReel(store, workspace, second.id, { ...reel, permalink: other.permalink })).toEqual({ kind: 'duplicate' })
  expect(() => updateReel(store, workspace, theirs.id, other)).toThrow(notFound)
  expect(() => updateReel(store, workspace, id, { ...reel, views: -1 })).toThrow()
  expect(listReels(store, workspace)).toEqual(before)
  // A Reel of another workspace is no duplicate.
  expect(updateReel(store, workspace, id, { ...reel, hook: 'Foreign' }).kind).toBe('saved')
  expect(listReels(store, foreign)).toEqual([theirs])
})

it('deletes one Reel, or every Reel of one account, in the workspace only', () => {
  const first = addOne(reel)
  addReels(store, workspace, [{ ...reel, hook: 'Second' }, { ...reel, hook: 'Third' }, other])
  const theirs = addOne(reel, foreign)
  expect(() => deleteReel(store, workspace, theirs.id)).toThrow(notFound)
  expect(hooks(deleteReel(store, workspace, first.id)).sort()).toEqual(['Pack one lens', 'Second', 'Third'])
  expect(() => deleteReel(store, workspace, first.id)).toThrow(notFound)
  expect(() => deleteAccountReels(store, workspace, 'two words')).toThrow()
  expect(hooks(deleteAccountReels(store, workspace, ' @Harbour.Notes '))).toEqual(['Pack one lens'])
  expect(hooks(deleteAccountReels(store, workspace, 'harbour.notes'))).toEqual(['Pack one lens'])
  expect(listReels(store, foreign)).toEqual([theirs])
})

it('connects the five channels and refuses malformed requests', async () => {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>()
  registerResearch({ handle: (channel, listener) => { handlers.set(channel, listener as never) } }, ['app://renderer'], store)
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!({ senderFrame: { url: 'app://renderer/index.html', parent: null } }, ...args)
  expect(await call(IPC.addReels, workspace, [{ ...reel, account: '@Harbour.Notes' }, other])).toMatchObject({ added: 2 })
  const [first, second] = listReels(store, workspace)
  expect(await call(IPC.listReels, workspace)).toEqual([first, second])
  expect(await call(IPC.updateReel, workspace, first!.id, { ...reel, account: first!.account, hook: 'Changed' })).toMatchObject({ kind: 'saved' })
  expect(await call(IPC.deleteReel, workspace, first!.id)).toEqual([second])
  expect(await call(IPC.deleteAccountReels, workspace, '@' + second!.account)).toEqual([])
  const requests = [
    [IPC.listReels, 'mine'], [IPC.addReels, workspace, reel], [IPC.addReels, workspace, [{ ...reel, multiple: 9 }]], [IPC.addReels, workspace, Array(MAX_ADDED_REELS + 1).fill(reel)],
    [IPC.updateReel, workspace, 'mine', reel], [IPC.updateReel, workspace, first!.id, { ...reel, enteredAt: 1 }], [IPC.deleteReel, workspace], [IPC.deleteAccountReels, workspace, 'two words']
  ] as const
  for (const [channel, ...args] of requests) await expect(call(channel, ...args)).rejects.toThrow('Invalid request')
})
