import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { localDay, withDay, withTime } from './date-time'
import { placement } from './placement'
import { validationText, type FieldState } from './validation'

describe('datetime-local helpers', () => {
  it('keeps the time when the day changes, and the day when the time changes', () => {
    expect(withDay('2026-12-01T08:45', '2026-12-31')).toBe('2026-12-31T08:45')
    expect(withDay('', '2026-12-31')).toBe('2026-12-31T12:00')
    expect(withTime('2026-12-01T08:45', { hour: '23' })).toBe('2026-12-01T23:45')
    expect(withTime('', { minute: '30' }, '2026-12-22')).toBe('2026-12-22T12:30')
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})

describe('placement', () => {
  const viewport = { width: 800, height: 600 }
  const box = { width: 200, height: 100 }
  it('goes under the anchor, flips above it and stays inside the viewport', () => {
    expect(placement({ top: 100, bottom: 140, left: 300, width: 40 }, box, viewport)).toEqual({ top: 146, left: 220 })
    expect(placement({ top: 540, bottom: 580, left: 790, width: 10 }, box, viewport)).toEqual({ top: 434, left: 592 })
    expect(placement({ top: 40, bottom: 580, left: 0, width: 10 }, box, viewport, 'start')).toEqual({ top: 492, left: 8 })
  })
})

describe('validationText', () => {
  const field = (type: string, validity: FieldState['validity'], extra = {}): FieldState =>
    ({ type, validity, validationMessage: 'custom', ...extra })
  const t = en.controls.validation

  it('names the failed constraint in the app language', () => {
    expect(validationText(t, field('text', { valueMissing: true }))).toBe(t.required)
    expect(validationText(t, field('select-one', { valueMissing: true }))).toBe(t.select)
    expect(validationText(t, field('datetime-local', { badInput: true, valueMissing: true }))).toBe(t.dateTime)
    expect(validationText(t, field('url', { typeMismatch: true }))).toBe(t.url)
    expect(validationText(t, field('number', { rangeUnderflow: true }, { min: '0' }))).toBe(t.min('0'))
    expect(validationText(t, field('text', { customError: true }))).toBe('custom')
  })
})
