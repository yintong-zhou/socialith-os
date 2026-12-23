import { z } from 'zod'
import type { AgentTurnStatus } from './agent'
import { competitorRow, type Competitor } from './competitors'
import { NICHE_DECISIONS, type NicheDecision } from './niche'

/**
 * Brand research of the local profile (YIN-5): it needs no workspace and belongs to none. Each saved check is one candidate
 * name with the products and names the AI found, the lookups the operator ran by hand, and the operator's decision.
 * It is preliminary research: nothing here states that a name, domain, handle or mark is available.
 */
export const BRAND_LIMITS = { name: 80, description: 300, note: 500 } as const
export const MAX_BRAND_ROWS = 20

export const brandInput = z.strictObject({
  name: z.string().trim().min(1).max(BRAND_LIMITS.name),
  /** What the product does. It decides which products compete with it. */
  description: z.string().trim().min(1).max(BRAND_LIMITS.description)
})
export type BrandInput = z.output<typeof brandInput>

export const PRODUCT_KINDS = ['open_source', 'saas', 'other'] as const
export const brandCompetitorRow = competitorRow.extend({ kind: z.enum(PRODUCT_KINDS) })
export const similarNameRow = z.strictObject({ name: z.string(), usedFor: z.string(), evidence: z.string(), sourceUrl: z.string() })
export const brandOutput = z.strictObject({ competitors: z.array(brandCompetitorRow), similarNames: z.array(similarNameRow) })
export type BrandCompetitor = Competitor & { kind: typeof PRODUCT_KINDS[number] }
export type SimilarName = z.infer<typeof similarNameRow> & { sourceInSearchTrace?: boolean }

/** Run by hand in the browser: the trademark registers block automated access (docs/legal/TRADEMARK.md) and Instagram is not scraped. */
export const BRAND_LOOKUPS = ['domain', 'instagram', 'github', 'tmview', 'uibm', 'wipo', 'uspto'] as const
export type BrandLookup = typeof BRAND_LOOKUPS[number]
export const LOOKUP_RESULTS = ['unchecked', 'no_conflict', 'conflict'] as const
export type LookupResult = typeof LOOKUP_RESULTS[number]
export type BrandLookups = Record<BrandLookup, LookupResult>
export const uncheckedLookups = (): BrandLookups =>
  Object.fromEntries(BRAND_LOOKUPS.map((lookup) => [lookup, 'unchecked'])) as BrandLookups

/** Where the operator runs a lookup. Only Instagram and GitHub have a documented address for a name; the others open their search page. */
export function lookupUrl(lookup: BrandLookup, name: string): string {
  const handle = name.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}._]/gu, '')
  return {
    domain: 'https://lookup.icann.org/',
    // A name that cannot be a handle as it is opens the home page: a shortened one would be the profile of someone else.
    instagram: 'https://www.instagram.com/' + (/^[a-z0-9._]{1,30}$/.test(handle) ? handle + '/' : ''),
    github: 'https://github.com/search?type=repositories&q=' + encodeURIComponent(name),
    tmview: 'https://www.tmdn.org/tmview/',
    uibm: 'https://uibm.mimit.gov.it/',
    wipo: 'https://branddb.wipo.int/',
    uspto: 'https://tmsearch.uspto.gov/'
  }[lookup]
}

/** Operator only: no AI or MCP path writes it. `go` keeps the name, `no_go` drops it. */
export const brandReview = z.strictObject({
  lookups: z.record(z.enum(BRAND_LOOKUPS), z.enum(LOOKUP_RESULTS)),
  decision: z.enum(NICHE_DECISIONS),
  decisionNote: z.string().trim().max(BRAND_LIMITS.note)
})
export type BrandReview = z.output<typeof brandReview>

export type BrandCheck = BrandInput & {
  id: string
  createdAt: number
  competitors: BrandCompetitor[]
  similarNames: SimilarName[]
  lookups: BrandLookups
  decision: NicheDecision
  decisionNote: string
  decidedAt: number | null
}
/** Empty lists are a result worth keeping: the operator still records the lookups and the decision. */
export type BrandResearchResult =
  | { status: 'completed'; check: BrandCheck }
  | { status: Exclude<AgentTurnStatus, 'completed'> | 'invalid_result' }
