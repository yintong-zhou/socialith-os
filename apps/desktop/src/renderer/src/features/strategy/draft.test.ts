import { describe, expect, it } from 'vitest'
import { nicheBriefInput, nicheSuggestionRequest, type NicheBrief } from '../../../../shared/niche'
import { currentFields, isDirty, toDraft, toInput } from './draft'

const format = (name: string) => ({ name, description: name + ' description', cadence: 'weekly' })
const brief: NicheBrief = {
  niche: 'Field service tips', audience: 'Technicians', positioning: 'Practical', voice: 'Plain',
  pillars: ['Tools', 'Safety', 'Handover'], formats: [format('Reel'), format('Carousel'), format('Story')],
  comparisonId: null, assessment: null, decision: 'go', decisionNote: 'ok', decidedAt: 1, updatedAt: 2
}
const request = (current: unknown) => ({ comparisonId: null, niche: 'x', current, mode: 'single', authors: [{ provider: 'codex', model: 'm' }], critic: null })

describe('strategy draft', () => {
  it('builds a strict save payload without the stored decision or timestamps', () => {
    const input = toInput({ ...toDraft(brief), pillars: [' Tools ', 'Safety', '', 'Handover'] })
    expect(input).toStrictEqual({
      niche: brief.niche, audience: 'Technicians', positioning: 'Practical', voice: 'Plain',
      pillars: ['Tools', 'Safety', 'Handover'], formats: brief.formats, comparisonId: null
    })
    expect(nicheBriefInput.safeParse(input).success).toBe(true)
    for (const [role, costUsd] of [['author', null], ['critic', '0.0004']] as const) {
      const criterion = { rating: 'medium' as const, note: 'Synthetic note.' }
      const assessment = {
        demand: criterion, saturation: criterion, differentiation: criterion, feasibility: criterion, risks: ['Synthetic risk'], citedCompetitors: [],
        provenance: { provider: 'openrouter' as const, model: 'synthetic/model-a', role, costUsd, createdAt: 1 }
      }
      const withAssessment = toInput(toDraft(brief), assessment)
      expect(withAssessment?.assessment).toEqual(assessment)
      expect(nicheBriefInput.safeParse(withAssessment).success).toBe(true)
    }
    expect(toInput(toDraft(brief))).not.toHaveProperty('assessment')
    expect(toInput(toDraft(null))).toBeNull()
    expect(toInput({ ...toDraft(brief), pillars: ['Tools', 'Safety'] })).toBeNull()
  })

  it('sends only the current fields that pass their own schema', () => {
    expect(currentFields(toDraft(null))).toBeNull()
    const partial = currentFields({
      ...toDraft(null), audience: 'Technicians', pillars: ['Tools', 'Safety', ''],
      formats: [format('Reel'), format('Carousel'), { name: 'Story', description: '', cadence: '' }]
    })
    expect(partial).toEqual({ audience: 'Technicians' })
    expect(nicheSuggestionRequest.safeParse(request(partial)).success).toBe(true)
    expect(nicheSuggestionRequest.safeParse(request(currentFields(toDraft(brief)))).success).toBe(true)
  })

  it('detects content changes only', () => {
    expect(isDirty(toDraft(brief), brief)).toBe(false)
    expect(isDirty({ ...toDraft(brief), voice: ' Plain ' }, brief)).toBe(false)
    expect(isDirty({ ...toDraft(brief), comparisonId: '7d0b5a2e-4f7c-4b9e-9d55-0d9f3f7c1a11' }, brief)).toBe(true)
    expect(isDirty(toDraft(null), null)).toBe(false)
  })
})
