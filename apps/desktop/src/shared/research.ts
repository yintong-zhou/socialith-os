import { z } from 'zod'
import type { AgentTurnStatus } from './agent'

export const IDEA_STATUSES = ['saved', 'shortlisted', 'archived'] as const
export const ideaStatus = z.enum(IDEA_STATUSES)
export const IDEA_LIMITS = { title: 160, niche: 200 } as const
export const ideaInput = z.strictObject({
  title: z.string().trim().min(1).max(IDEA_LIMITS.title),
  sourceUrl: z.string().trim().min(1).max(2048),
  /** As long as the niche of a brief, which a proposed idea takes over. */
  niche: z.string().trim().min(1).max(IDEA_LIMITS.niche),
  evidence: z.string().trim().min(1).max(4000),
  status: ideaStatus
})

export type IdeaInput = z.infer<typeof ideaInput>
export type IdeaStatus = z.infer<typeof ideaStatus>
/** `used`: a slot of the plan or a draft already comes from it. Those of an archived draft do not count. */
export type ResearchIdea = IdeaInput & { id: string; used: boolean }
export type ResearchReference = Omit<ResearchIdea, 'status' | 'used'>
export type AddIdeaResult = { kind: 'created' | 'duplicate'; idea: ResearchIdea } | { kind: 'invalidSource' }

export const MAX_PROPOSED_IDEAS = 10
export const IDEA_KINDS = ['teach', 'opinion', 'proof', 'story', 'offer'] as const
export type IdeaKind = typeof IDEA_KINDS[number]
/** These build on what happened to the operator or on what they sell. No search finds that, so the AI must not fill it in. */
export const needsOwnFacts = (kind: IdeaKind): boolean => kind !== 'teach' && kind !== 'opinion'

/** An AI proposal (YIN-74). Proposing saves nothing: the operator saves an idea through addResearchIdea, without kind and pillar. */
export const ideaProposalRow = z.strictObject({
  title: z.string(), kind: z.enum(IDEA_KINDS), pillar: z.string(), evidence: z.string(), sourceUrl: z.string()
})
export const ideaProposalOutput = z.strictObject({ ideas: z.array(ideaProposalRow) })
export type IdeaProposal = z.infer<typeof ideaProposalRow> & { sourceInSearchTrace?: boolean }
export type ProposeIdeasResult =
  | { status: 'completed'; ideas: IdeaProposal[] }
  | { status: Exclude<AgentTurnStatus, 'completed'> | 'invalid_result' | 'no_results' | 'no_brief' | 'no_go' }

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
