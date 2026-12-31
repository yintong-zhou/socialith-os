import { expect, it } from 'vitest'
import { proposalBlock, showFilters } from './idea-rules'

it('sends to Strategy only without a brief or with a No-go one', () => {
  expect(proposalBlock(null)).toBe('no_brief')
  expect(proposalBlock({ decision: 'no_go' })).toBe('no_go')
  expect(proposalBlock({ decision: 'undecided' })).toBeUndefined()
  expect(proposalBlock({ decision: 'go' })).toBeUndefined()
})

it('shows the filters for a long list, and always while one is in use', () => {
  expect(showFilters(6, '', '', '')).toBe(false)
  expect(showFilters(7, '', '', '')).toBe(true)
  expect(showFilters(1, '', '', 'archived')).toBe(true)
})
