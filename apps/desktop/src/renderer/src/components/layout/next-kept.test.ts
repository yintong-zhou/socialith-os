import { describe, expect, it } from 'vitest'
import { nextKept } from './next-kept'

describe('nextKept', () => {
  it('keeps a page left with work in progress and drops one without', () => {
    expect(nextKept([], 'studio', 'research', { studio: 1 })).toEqual(['studio'])
    expect(nextKept([], 'studio', 'research', { studio: 0 })).toEqual([])
    expect(nextKept([], 'studio', 'research', {})).toEqual([])
  })

  it('never lists the page that is shown', () => {
    expect(nextKept(['studio', 'strategy'], 'research', 'studio', { research: 2 })).toEqual(['strategy', 'research'])
  })

  it('keeps a hidden page whose work ended, until the operator has seen it', () => {
    expect(nextKept(['studio'], 'research', 'overview', { studio: 0 })).toEqual(['studio'])
    expect(nextKept(['studio'], 'overview', 'studio', { studio: 0 })).toEqual([])
    expect(nextKept([], 'studio', 'overview', { studio: 0 })).toEqual([])
  })
})
