import { z } from 'zod'
import type { AgentTurnStatus } from './agent'

export const competitorNiche = z.string().trim().min(1).max(200)
export const MAX_COMPETITORS = 20
export const competitorRow = z.strictObject({
  name: z.string(), relevance: z.enum(['direct', 'adjacent']), audience: z.string(),
  offer: z.string(), evidence: z.string(), sourceUrl: z.string()
})
export const competitorOutput = z.strictObject({ competitors: z.array(competitorRow) })
export type Competitor = z.infer<typeof competitorRow> & { sourceInSearchTrace?: boolean }
export type Comparison = {
  id: string; niche: string; createdAt: number; competitors: Competitor[]
}
export type ComparisonResult =
  | { status: 'completed'; comparison: Comparison }
  | { status: Exclude<AgentTurnStatus, 'completed'> | 'invalid_result' | 'no_results' }
