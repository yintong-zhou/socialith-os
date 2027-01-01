import type { Comparison } from '../../../../shared/competitors'
import type { NicheBrief } from '../../../../shared/niche'
import { normalizeResearchText } from '../../../../shared/research'

/** Why main would refuse to propose ideas (AGENT_RUNTIME, "Idea proposals"). Undefined when it can. */
export const proposalBlock = (brief: Pick<NicheBrief, 'decision'> | null): 'no_brief' | 'no_go' | undefined =>
  !brief ? 'no_brief' : brief.decision === 'no_go' ? 'no_go' : undefined

/**
 * The comparison of a run. `picked` is the operator's own choice: '' is none, undefined is no choice yet. Without one, or when it no longer
 * exists, it is the one linked to the brief, else the newest on the same niche. `comparisons` come newest first.
 */
export function chosenComparison(
  picked: string | undefined, brief: Pick<NicheBrief, 'comparisonId' | 'niche'>, comparisons: Comparison[]
): Comparison | undefined {
  if (picked === '') return undefined
  const niche = normalizeResearchText(brief.niche)
  return comparisons.find(({ id }) => id === picked) ?? comparisons.find(({ id }) => id === brief.comparisonId)
    ?? comparisons.find((item) => normalizeResearchText(item.niche) === niche)
}

/** Six ideas are read at a glance. A filter in use always stays in sight: without it the list would look complete. */
export const showFilters = (ideas: number, ...filters: string[]): boolean => ideas > 6 || filters.some(Boolean)
