import { z } from 'zod'

export const IDEA_STATUSES = ['saved', 'shortlisted', 'archived'] as const
export const ideaStatus = z.enum(IDEA_STATUSES)
export const ideaInput = z.strictObject({
  title: z.string().trim().min(1).max(160),
  sourceUrl: z.string().trim().min(1).max(2048),
  niche: z.string().trim().min(1).max(80),
  evidence: z.string().trim().min(1).max(4000),
  status: ideaStatus
})

export type IdeaInput = z.infer<typeof ideaInput>
export type IdeaStatus = z.infer<typeof ideaStatus>
export type ResearchIdea = IdeaInput & { id: string }
export type ResearchReference = Omit<ResearchIdea, 'status'>
export type AddIdeaResult = { kind: 'created' | 'duplicate'; idea: ResearchIdea } | { kind: 'invalidSource' }

export function normalizeResearchText(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()
}

export function filterResearchIdeas(
  ideas: ResearchIdea[], query: string, niche: string, status: IdeaStatus | ''
): ResearchIdea[] {
  const terms = normalizeResearchText(query).split(' ').filter(Boolean)
  return ideas.filter((idea) => {
    if ((niche && normalizeResearchText(idea.niche) !== niche) || (status && idea.status !== status)) return false
    const text = normalizeResearchText([idea.title, idea.niche, idea.evidence, idea.sourceUrl].join(' '))
    return terms.every((term) => text.includes(term))
  })
}
