import { expect, it } from 'vitest'
import { trendWindow } from './research'

it('counts back whole local days, over the end of a month, a leap day and a year', () => {
  expect(trendWindow(7, new Date(2027, 2, 3, 0, 0, 1))).toEqual({ from: '2027-02-24', to: '2027-03-03' })
  expect(trendWindow(7, new Date(2027, 2, 3, 23, 59, 59))).toEqual({ from: '2027-02-24', to: '2027-03-03' })
  expect(trendWindow(30, new Date(2028, 2, 15, 12))).toEqual({ from: '2028-02-14', to: '2028-03-15' })
  expect(trendWindow(15, new Date(2027, 0, 5, 12))).toEqual({ from: '2026-12-21', to: '2027-01-05' })
})
