import { z } from 'zod'
import type { AgentTurnStatus } from './agent'
import { CONTENT_FORMATS, type ContentFormat } from './studio'

export const IDEA_STATUSES = ['saved', 'shortlisted', 'archived'] as const
export const ideaStatus = z.enum(IDEA_STATUSES)
export const IDEA_LIMITS = { title: 160, niche: 200, postTypeReason: 200 } as const
export const ideaInput = z.strictObject({
  title: z.string().trim().min(1).max(IDEA_LIMITS.title),
  sourceUrl: z.string().trim().min(1).max(2048),
  /** As long as the niche of a brief, which a proposed idea takes over. */
  niche: z.string().trim().min(1).max(IDEA_LIMITS.niche),
  evidence: z.string().trim().min(1).max(4000),
  status: ideaStatus,
  /** A starting point for the draft and the plan. Null is not decided yet. */
  postType: z.enum(CONTENT_FORMATS).nullable().default(null)
})

export type IdeaInput = z.input<typeof ideaInput>
export type IdeaStatus = z.infer<typeof ideaStatus>
/** `used`: a slot of the plan or a draft already comes from it. Those of an archived draft do not count. */
export type ResearchIdea = z.output<typeof ideaInput> & { id: string; used: boolean }
export type ResearchReference = Omit<ResearchIdea, 'status' | 'used'>
export type AddIdeaResult = { kind: 'created' | 'duplicate'; idea: ResearchIdea } | { kind: 'invalidSource' }

export const MAX_PROPOSED_IDEAS = 10
export const IDEA_KINDS = ['teach', 'opinion', 'proof', 'story', 'offer'] as const
export type IdeaKind = typeof IDEA_KINDS[number]
/** These build on what happened to the operator or on what they sell. No search finds that, so the AI must not fill it in. */
export const needsOwnFacts = (kind: IdeaKind): boolean => kind !== 'teach' && kind !== 'opinion'

/** An AI proposal (YIN-74). Proposing saves nothing: the operator saves an idea through addResearchIdea, without kind, pillar and the reason of the post type. */
export const ideaProposalRow = z.strictObject({
  title: z.string(), kind: z.enum(IDEA_KINDS), pillar: z.string(), postType: z.enum(CONTENT_FORMATS), postTypeReason: z.string(),
  evidence: z.string(), sourceUrl: z.string()
})

/** Days to look back for what is spreading in the niche. A run without a period looks for ideas of any age. */
export const TREND_PERIODS = [7, 15, 30] as const
export type TrendPeriod = typeof TREND_PERIODS[number]
export const MAX_TRENDS = 5
/** Rows of the comparison that go into the prompt, direct competitors first. The panel names this limit. */
export const MAX_SENT_COMPETITORS = 10
/** Collected Reels the operator picks for a run. They always go into the prompt, so there are few. */
export const MAX_SENT_REELS = 10
/**
 * `comparisonId` is a saved competitor comparison of the same workspace, so that the ideas fill the gaps those accounts leave.
 * `reelIds` are ranked Reels of the same workspace (YIN-86), whose openings show a structure to adapt.
 */
export const proposeIdeasRequest = z.strictObject({
  period: z.literal(TREND_PERIODS).nullable(), comparisonId: z.uuid().nullable(), reelIds: z.array(z.uuid()).max(MAX_SENT_REELS)
})
export type ProposeIdeasRequest = z.infer<typeof proposeIdeasRequest>

/** What a dated web source says is spreading. Never a measure of Instagram: the date and every number are the AI's reading of the page. */
export const trendRow = z.strictObject({ title: z.string(), evidence: z.string(), publishedOn: z.string(), sourceUrl: z.string() })
export type Trend = z.infer<typeof trendRow> & { sourceInSearchTrace?: boolean }

/** First and last day of a period, as YYYY-MM-DD in local time. `period` is how many days back the first one is. */
export function trendWindow(period: TrendPeriod, now = new Date()): { from: string; to: string } {
  const day = (back: number) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back)
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
  }
  return { from: day(period), to: day(0) }
}

/** `publishedOn` is set only by a run with a period. */
export type IdeaProposal = Omit<z.infer<typeof ideaProposalRow>, 'postType'> & {
  /** Null when the AI named none that exists. The reason is then of no use, and it can also be missing on its own: ''. */
  postType: ContentFormat | null
  publishedOn?: string
  sourceInSearchTrace?: boolean
  /** The opening line of the picked Reel on which the AI says it built the title. */
  opening?: string
}
/** `trends` is set only by a run with a period. One of the two lists can then be empty, never both. */
export type ProposeIdeasResult =
  | { status: 'completed'; ideas: IdeaProposal[]; trends?: Trend[] }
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
