import { editorialPlan, wallTime, wallTimeFormatter, type EditorialPlan, type PlannedTime } from '../../shared/editorial'
import { StudioFailure } from './studio-media'

const DAY = 24 * 60 * 60 * 1000

export function resolvePlannedTime(input: EditorialPlan): PlannedTime | null {
  if (!editorialPlan.safeParse(input).success) throw new StudioFailure('invalidPlannedTime')
  if (!input) return null
  const { local, timeZone } = input
  const wallUtc = Date.parse(`${local}:00Z`)
  if (!Number.isFinite(wallUtc) || new Date(wallUtc).toISOString().slice(0, 16) !== local) {
    throw new StudioFailure('invalidPlannedTime')
  }
  if (!/^[a-zA-Z][a-zA-Z0-9_+/-]*$/.test(timeZone)) throw new StudioFailure('invalidPlannedTime')

  let formatter: Intl.DateTimeFormat
  try {
    formatter = wallTimeFormatter(timeZone)
  } catch {
    throw new StudioFailure('invalidPlannedTime')
  }
  // Sample the offsets on both sides of the requested day. Validate the candidate instants by round-trip.
  const offsets = new Set([wallUtc - DAY, wallUtc, wallUtc + DAY].map((at) => Date.parse(`${wallTime(formatter, at)}Z`) - at))
  const candidates = [...offsets].map((offset) => wallUtc - offset)
    .filter((at) => wallTime(formatter, at) === `${local}:00`)
  if (candidates.length !== 1) throw new StudioFailure('invalidPlannedTime')
  return { at: candidates[0]!, timeZone: formatter.resolvedOptions().timeZone }
}
