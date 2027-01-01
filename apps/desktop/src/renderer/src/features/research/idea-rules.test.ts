import { expect, it } from 'vitest'
import { chosenComparison, proposalBlock, showFilters } from './idea-rules'

it('sends to Strategy only without a brief or with a No-go one', () => {
  expect(proposalBlock(null)).toBe('no_brief')
  expect(proposalBlock({ decision: 'no_go' })).toBe('no_go')
  expect(proposalBlock({ decision: 'undecided' })).toBeUndefined()
  expect(proposalBlock({ decision: 'go' })).toBeUndefined()
})

it('starts from the comparison of the brief, then the newest on its niche, and keeps the choice of the operator while it exists', () => {
  const comparisons = [['new', 'Street food'], ['same', ' quick  DINNERS '], ['older', 'Quick dinners']]
    .map(([id = '', niche = '']) => ({ id, niche, createdAt: 0, competitors: [] }))
  const choose = (picked: string | undefined, comparisonId: string | null, niche = 'Quick dinners') =>
    chosenComparison(picked, { comparisonId, niche }, comparisons)?.id
  expect(choose(undefined, 'new')).toBe('new')
  expect(choose(undefined, null)).toBe('same')
  expect(choose(undefined, 'deleted')).toBe('same')
  expect(choose(undefined, null, 'Gardening')).toBeUndefined()
  expect(choose('older', 'new')).toBe('older')
  expect(choose('deleted', 'new')).toBe('new')
  expect(choose('', 'new')).toBeUndefined()
})

it('shows the filters for a long list, and always while one is in use', () => {
  expect(showFilters(6, '', '', '')).toBe(false)
  expect(showFilters(7, '', '', '')).toBe(true)
  expect(showFilters(1, '', '', 'archived')).toBe(true)
})
