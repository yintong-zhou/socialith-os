import type { Messages } from '../i18n/en'

/** The part of a form control this reads; structural, so the tests need no DOM. */
export type FieldState = {
  type: string
  validationMessage: string
  validity: Partial<Record<
    'badInput' | 'customError' | 'valueMissing' | 'typeMismatch' | 'rangeUnderflow' | 'rangeOverflow' | 'stepMismatch' | 'tooShort', boolean
  >>
  min?: string
  max?: string
  minLength?: number
}

/** App-language text for a failed constraint: `validationMessage` follows the Chromium locale, not the app's. */
export function validationText(t: Messages['controls']['validation'], field: FieldState): string {
  const { validity } = field
  const { min = '', max = '', minLength = 0 } = field
  // A half-typed date or number is also reported as missing, so this comes first.
  if (validity.badInput) return field.type === 'datetime-local' ? t.dateTime : t.number
  if (validity.customError) return field.validationMessage
  if (validity.valueMissing) return field.type === 'select-one' ? t.select : t.required
  if (validity.typeMismatch && field.type === 'url') return t.url
  if (validity.rangeUnderflow) return t.min(min)
  if (validity.rangeOverflow) return t.max(max)
  if (validity.stepMismatch) return t.wholeNumber
  if (validity.tooShort) return t.tooShort(minLength)
  return t.invalid
}
