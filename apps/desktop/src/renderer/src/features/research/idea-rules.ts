import type { NicheBrief } from '../../../../shared/niche'

/** Why main would refuse to propose ideas (AGENT_RUNTIME, "Idea proposals"). Undefined when it can. */
export const proposalBlock = (brief: Pick<NicheBrief, 'decision'> | null): 'no_brief' | 'no_go' | undefined =>
  !brief ? 'no_brief' : brief.decision === 'no_go' ? 'no_go' : undefined

/** Six ideas are read at a glance. A filter in use always stays in sight: without it the list would look complete. */
export const showFilters = (ideas: number, ...filters: string[]): boolean => ideas > 6 || filters.some(Boolean)
