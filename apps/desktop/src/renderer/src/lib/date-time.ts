/** Helpers for the `YYYY-MM-DDTHH:mm` value of a datetime-local field. Wall time: no time zone is involved. */

const pad = (value: number): string => String(value).padStart(2, '0')

export function localDay(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Picks a day and keeps the time; an empty field starts at noon, which the picker shows. */
export function withDay(value: string, day: string): string {
  return `${day}T${value.slice(11, 16) || '12:00'}`
}

/** Changes the hour or the minute; an empty field starts today. */
export function withTime(value: string, part: { hour?: string; minute?: string }, today = localDay()): string {
  const [hour = '12', minute = '00'] = value.slice(11, 16).split(':').filter(Boolean)
  return `${value.slice(0, 10) || today}T${part.hour ?? hour}:${part.minute ?? minute}`
}
