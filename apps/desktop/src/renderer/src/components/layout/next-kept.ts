/** How many reasons each page has to stay mounted. */
export type Holds = Record<string, number>

/** The pages that stay mounted, hidden, once `active` replaces `current`. */
export function nextKept(kept: string[], current: string, active: string, holds: Holds): string[] {
  return [...kept, ...(holds[current] ? [current] : [])].filter((id) => id !== active)
}
