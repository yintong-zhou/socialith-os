import { z } from 'zod'
import { CLI_PROVIDERS, type ProviderChoice, type ProviderRunStatus } from './ai-provider'
import { competitorNiche, MAX_COMPETITORS } from './competitors'

/**
 * Niche brief of one workspace in the two-account pilot (YIN-51). The brief is operator content; the assessment is an
 * AI hypothesis grounded only in a saved competitor comparison, never evidence or metrics; go/no-go is operator-only.
 */
export const NICHE_DECISIONS = ['undecided', 'go', 'no_go'] as const
export const NICHE_RATINGS = ['low', 'medium', 'high'] as const
/** What the operator wants followers to do. It shapes a suggestion and is not saved: the brief says it in its own words. */
export const NICHE_GOALS = ['community', 'contacts', 'sales', 'traffic'] as const
export type NicheGoal = typeof NICHE_GOALS[number]
export type NicheDecision = typeof NICHE_DECISIONS[number]

export const NICHE_LIMITS = {
  audience: 500, positioning: 500, voice: 300, pillar: 80, formatName: 60, formatDescription: 300, cadence: 60,
  note: 400, risk: 300, risks: 5, decisionNote: 1000
} as const

// No control characters and no lone surrogates: quoted in a prompt, a brief at most doubles in length.
// No bidi overrides or tag characters either: invisible text could carry instructions to agents that read the brief over MCP.
// Other format characters stay allowed, so ZWJ emoji keep working.
const invisible = /[\u202A-\u202E\u2066-\u2069\u{E0000}-\u{E007F}]/u
export const line = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}\p{Cs}]*$/u).refine((value) => !invisible.test(value))
/** Bounded text for anything a model wrote: no control characters, bidi overrides or tag characters. Other invisible ones, such as ZWJ, pass. */
export const text = (max: number) => z.string().trim().min(1).max(max).regex(/^(?:[^\p{Cc}\p{Cs}]|[\t\n\r])*$/u)
  .refine((value) => !invisible.test(value))
const nicheName = competitorNiche.refine((value) => !invisible.test(value))

export const nicheFormat = z.strictObject({
  name: line(NICHE_LIMITS.formatName), description: text(NICHE_LIMITS.formatDescription), cadence: line(NICHE_LIMITS.cadence)
})
export const nicheBriefFields = z.strictObject({
  niche: nicheName,
  audience: text(NICHE_LIMITS.audience),
  positioning: text(NICHE_LIMITS.positioning),
  voice: text(NICHE_LIMITS.voice),
  pillars: z.array(line(NICHE_LIMITS.pillar)).min(3).max(6),
  formats: z.array(nicheFormat).min(3).max(5)
})
export type NicheFormat = z.infer<typeof nicheFormat>
export type NicheBriefFields = z.infer<typeof nicheBriefFields>

export const modelId = z.string().regex(/^[\w.:/~-]{1,200}$/)
export const providerChoice = z.discriminatedUnion('provider', [
  z.strictObject({ provider: z.enum(CLI_PROVIDERS), model: modelId, effort: z.string().regex(/^[a-z_]{1,20}$/).optional() }),
  z.strictObject({ provider: z.literal('openrouter'), model: modelId })
])

const criterion = z.strictObject({ rating: z.enum(NICHE_RATINGS), note: text(NICHE_LIMITS.note) })
/** AI hypothesis about the niche. Ratings are qualitative; `citedCompetitors` only names rows of the linked comparison. */
export const nicheAssessmentFields = z.strictObject({
  demand: criterion, saturation: criterion, differentiation: criterion, feasibility: criterion,
  risks: z.array(text(NICHE_LIMITS.risk)).max(NICHE_LIMITS.risks),
  citedCompetitors: z.array(z.string().trim().min(1).max(160)).max(MAX_COMPETITORS)
})
export const nicheProvenance = z.strictObject({
  provider: z.enum([...CLI_PROVIDERS, 'openrouter']), model: modelId, role: z.enum(['author', 'critic']),
  /** Decimal USD the provider reported, or null when it reported none (Codex and Claude Code run on plan quota). */
  costUsd: z.string().regex(/^\d+(\.\d+)?([eE][+-]?\d+)?$/).nullable(),
  createdAt: z.int().positive()
})
export const nicheAssessment = nicheAssessmentFields.extend({ provenance: nicheProvenance })
export type NicheAssessment = z.infer<typeof nicheAssessment>

/** Operator save. An omitted comparisonId or assessment keeps the stored one; null clears it. */
export const nicheBriefInput = nicheBriefFields.extend({
  comparisonId: z.uuid().nullable().optional(),
  assessment: nicheAssessment.nullable().optional()
})
export type NicheBriefInput = z.input<typeof nicheBriefInput>
export const nicheDecisionInput =z.strictObject({
  decision: z.enum(NICHE_DECISIONS), note: z.string().trim().max(NICHE_LIMITS.decisionNote)
})

export type NicheBrief = NicheBriefFields & {
  comparisonId: string | null
  assessment: NicheAssessment | null
  decision: NicheDecision
  decisionNote: string
  decidedAt: number | null
  updatedAt: number
}
/** One side of the pilot comparison. competitorCount is null when no comparison is linked. */
export type NicheSide = { workspaceId: string; workspaceName: string; brief: NicheBrief | null; competitorCount: number | null }

/** Panel mode runs two authors in parallel, so they must use different providers: each CLI has one session slot. */
export const nicheSuggestionRequest = z.strictObject({
  comparisonId: z.uuid().nullable(),
  niche: nicheName,
  goal: z.enum(NICHE_GOALS).optional(),
  current: nicheBriefFields.omit({ niche: true }).partial().nullable(),
  mode: z.enum(['single', 'panel']),
  authors: z.array(providerChoice).min(1).max(2),
  critic: providerChoice.nullable()
}).refine(({ mode, authors }) =>
  authors.length === (mode === 'single' ? 1 : 2) && new Set(authors.map(({ provider }) => provider)).size === authors.length)
export type NicheSuggestionRequest = z.infer<typeof nicheSuggestionRequest>

export type NicheRunStatus = ProviderRunStatus | 'invalid_result'
/** Suggestions are never saved; the operator saves a brief explicitly. */
export type NicheAuthorResult = {
  choice: ProviderChoice
  status: NicheRunStatus
  costUsd: string | null
  brief?: NicheBriefFields
  assessment?: NicheAssessment
  /** The critic's run on this brief. A valid critique replaces `assessment` (role 'critic'). */
  critique?: { status: NicheRunStatus; costUsd: string | null }
}
export type NicheSuggestionResult = { authors: NicheAuthorResult[] }
