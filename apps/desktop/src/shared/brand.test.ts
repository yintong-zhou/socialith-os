import { expect, it } from 'vitest'
import { BRAND_LOOKUPS, brandReview, lookupUrl, uncheckedLookups } from './brand'

it('builds lookup addresses that a hostile or non-Latin name cannot redirect', () => {
  expect(lookupUrl('instagram', 'Caffè & Co')).toBe('https://www.instagram.com/caffeco/')
  expect(lookupUrl('instagram', '../accounts?x=1')).toBe('https://www.instagram.com/..accountsx1/')
  for (const name of ['品牌', '品牌 Go', 'Straße', 'Øre', 'x'.repeat(31)]) expect(lookupUrl('instagram', name)).toBe('https://www.instagram.com/')
  expect(new URL(lookupUrl('github', 'a&q=b#c')).searchParams.getAll('q')).toEqual(['a&q=b#c'])
  for (const lookup of BRAND_LOOKUPS) expect(new URL(lookupUrl(lookup, 'Name')).protocol).toBe('https:')
})

it('requires every lookup in a review', () => {
  const review = { lookups: uncheckedLookups(), decision: 'undecided', decisionNote: '' }
  expect(brandReview.safeParse(review).success).toBe(true)
  expect(brandReview.safeParse({ ...review, lookups: { domain: 'conflict' } }).success).toBe(false)
})
