import { and, desc, eq } from 'drizzle-orm'
import { ideaInput, normalizeResearchText, type AddIdeaResult, type IdeaInput, type IdeaStatus } from '../../shared/research'
import { externalUrl } from '../ipc'
import { researchIdeas } from '../storage/schema'
import type { Store } from '../storage/store'
import { getWorkspace, ServiceError } from './drafts'

export const researchReferenceFields = {
  id: researchIdeas.id, title: researchIdeas.title, sourceUrl: researchIdeas.sourceUrl,
  niche: researchIdeas.niche, evidence: researchIdeas.evidence
}
const ideaFields = { ...researchReferenceFields, status: researchIdeas.status }

function normalizedSource(value: string): string {
  const url = new URL(value)
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith('utm_')) url.searchParams.delete(key)
  }
  url.search = url.searchParams.toString()
  return url.href
}

export function listResearchIdeas(store: Store, workspaceId: string) {
  getWorkspace(store, workspaceId)
  return store.db.select(ideaFields).from(researchIdeas).where(eq(researchIdeas.workspaceId, workspaceId))
    .orderBy(desc(researchIdeas.createdAt), desc(researchIdeas.id)).all()
}

export function addResearchIdea(store: Store, workspaceId: string, input: IdeaInput): AddIdeaResult {
  const fields = ideaInput.parse(input)
  const source = externalUrl.safeParse(fields.sourceUrl)
  if (!source.success) return { kind: 'invalidSource' }
  const titleKey = normalizeResearchText(fields.title)
  const sourceKey = normalizedSource(source.data)
  return store.db.transaction((tx) => {
    const identity = [researchIdeas.workspaceId, researchIdeas.titleKey, researchIdeas.sourceKey]
    const idea = tx.insert(researchIdeas).values({ ...fields, workspaceId, titleKey, sourceKey })
      .onConflictDoNothing({ target: identity }).returning(ideaFields).get()
    if (idea) return { kind: 'created', idea }
    const existing = tx.select(ideaFields).from(researchIdeas).where(and(
      eq(researchIdeas.workspaceId, workspaceId), eq(researchIdeas.titleKey, titleKey), eq(researchIdeas.sourceKey, sourceKey)
    )).get()
    if (!existing) throw new ServiceError('NOT_FOUND', 'Research idea not found')
    return { kind: 'duplicate', idea: existing }
  }, { behavior: 'immediate' })
}

export function setResearchIdeaStatus(store: Store, workspaceId: string, id: string, status: IdeaStatus) {
  const idea = store.db.update(researchIdeas).set({ status })
    .where(and(eq(researchIdeas.workspaceId, workspaceId), eq(researchIdeas.id, id))).returning(ideaFields).get()
  if (!idea) throw new ServiceError('NOT_FOUND', 'Research idea not found')
  return idea
}
