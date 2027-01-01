import { expect, test } from 'vitest'
import { startPath, type StartFacts } from './start-path'

const empty: StartFacts = { brief: null, ideas: [], slots: 0, drafts: 0 }
const states = (facts: Partial<StartFacts>) => startPath({ ...empty, ...facts })?.map(({ state }) => state)
const saved = { status: 'saved', used: false } as const

test('leads a new workspace to its first post, one step at a time', () => {
  expect(states({})).toEqual(['current', 'next', 'next', 'next'])
  expect(states({ brief: { decision: 'undecided' } })).toEqual(['done', 'current', 'next', 'next'])
  expect(states({ brief: { decision: 'go' }, ideas: [saved] })).toEqual(['done', 'done', 'current', 'next'])
  expect(states({ brief: { decision: 'go' }, ideas: [saved], slots: 3 })).toEqual(['done', 'done', 'done', 'current'])
  expect(states({ brief: { decision: 'go' }, ideas: [saved], slots: 3, drafts: 1 })).toBeUndefined()
})

test('goes back to the first missing step', () => {
  expect(states({ slots: 2 })).toEqual(['current', 'next', 'done', 'next'])
  // Proposals refuse a No-go brief.
  expect(states({ brief: { decision: 'no_go' }, ideas: [saved] })).toEqual(['current', 'done', 'next', 'next'])
})

test('an archived idea counts only when something was made from it', () => {
  const brief = { decision: 'undecided' } as const
  expect(states({ brief, ideas: [{ status: 'archived', used: false }] })?.[1]).toBe('current')
  expect(states({ brief, ideas: [{ status: 'archived', used: true }] })?.[1]).toBe('done')
})
