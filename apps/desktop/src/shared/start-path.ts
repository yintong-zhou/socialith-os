import type { NicheBrief } from './niche'
import type { ResearchIdea } from './research'

/** The way of a new workspace to its first post, in order. It ends there: Overview then shows the next actions. */
export const START_STEPS = ['strategy', 'ideas', 'plan', 'post'] as const
export type StartStep = typeof START_STEPS[number]
export type StartFacts = {
  brief: Pick<NicheBrief, 'decision'> | null
  ideas: readonly Pick<ResearchIdea, 'status' | 'used'>[]
  slots: number
  drafts: number
}
export type StartPath = { step: StartStep; state: 'done' | 'current' | 'next' }[]

/**
 * Derived from what is saved, so it needs no state of its own. The first missing step is the current one, also when a later one is
 * done. Null with a draft in the workspace: whoever has one no longer needs the way to it.
 */
export function startPath({ brief, ideas, slots, drafts }: StartFacts): StartPath | null {
  if (drafts > 0) return null
  const done: Record<StartStep, boolean> = {
    // No-go blocks every proposal, so the strategy is still to be found. An undecided brief blocks nothing.
    strategy: brief !== null && brief.decision !== 'no_go',
    ideas: ideas.some(({ status, used }) => used || status !== 'archived'),
    plan: slots > 0,
    post: false
  }
  const current = START_STEPS.find((step) => !done[step])
  return START_STEPS.map((step) => ({ step, state: done[step] ? 'done' : step === current ? 'current' : 'next' }))
}
