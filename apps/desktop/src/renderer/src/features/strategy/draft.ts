import {
  nicheBriefFields, nicheBriefInput,
  type NicheAssessment, type NicheBrief, type NicheBriefFields, type NicheBriefInput, type NicheFormat, type NicheSuggestionRequest
} from '../../../../shared/niche'

/** Editor state. Strings stay as typed; `comparisonId` is '' for none. */
export type Draft = Omit<NicheBriefFields, 'pillars' | 'formats'> & { pillars: string[]; formats: NicheFormat[]; comparisonId: string }

const blankFormat = (): NicheFormat => ({ name: '', description: '', cadence: '' })

export function toDraft(brief: (NicheBriefFields & Pick<NicheBrief, 'comparisonId'>) | null): Draft {
  if (!brief) {
    return { niche: '', audience: '', positioning: '', voice: '', pillars: ['', '', ''], formats: [blankFormat(), blankFormat(), blankFormat()], comparisonId: '' }
  }
  const { niche, audience, positioning, voice, pillars, formats, comparisonId } = brief
  return { niche, audience, positioning, voice, pillars: [...pillars], formats: formats.map((format) => ({ ...format })), comparisonId: comparisonId ?? '' }
}

/** Trimmed fields with empty pillar and format rows dropped. Not validated. */
function fields(draft: Draft): NicheBriefFields {
  const trim = (value: string) => value.trim()
  return {
    niche: trim(draft.niche), audience: trim(draft.audience), positioning: trim(draft.positioning), voice: trim(draft.voice),
    pillars: draft.pillars.map(trim).filter(Boolean),
    formats: draft.formats.map(({ name, description, cadence }) => ({ name: trim(name), description: trim(description), cadence: trim(cadence) }))
      .filter(({ name, description, cadence }) => name || description || cadence)
  }
}

/**
 * The save payload, or null when the brief is not valid yet. Built key by key: the IPC schema is strict, so the stored
 * brief's decision and timestamps must never be spread in. Omitting `assessment` keeps the stored one.
 */
export function toInput(draft: Draft, assessment?: NicheAssessment): NicheBriefInput | null {
  const input: NicheBriefInput = { ...fields(draft), comparisonId: draft.comparisonId || null, ...(assessment && { assessment }) }
  return nicheBriefInput.safeParse(input).success ? input : null
}

/** The current brief for a suggestion: only the keys that already pass their own schema, or null. */
export function currentFields(draft: Draft): NicheSuggestionRequest['current'] {
  const values = fields(draft)
  const shape = nicheBriefFields.shape
  const current: NonNullable<NicheSuggestionRequest['current']> = {}
  if (shape.audience.safeParse(values.audience).success) current.audience = values.audience
  if (shape.positioning.safeParse(values.positioning).success) current.positioning = values.positioning
  if (shape.voice.safeParse(values.voice).success) current.voice = values.voice
  if (shape.pillars.safeParse(values.pillars).success) current.pillars = values.pillars
  if (shape.formats.safeParse(values.formats).success) current.formats = values.formats
  return Object.keys(current).length ? current : null
}

/** True when the draft's content or linked research differs from the saved brief. */
export function isDirty(draft: Draft, brief: NicheBrief | null): boolean {
  const key = (value: Draft) => JSON.stringify([fields(value), value.comparisonId])
  return key(draft) !== key(toDraft(brief))
}
