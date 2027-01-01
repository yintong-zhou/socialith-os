import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm'
import { ideaInput, normalizeResearchText, type AddIdeaResult, type IdeaInput, type IdeaStatus, type ResearchIdea } from '../../shared/research'
import { externalUrl } from '../ipc'
import { contents, draftResearchIdeas, planSlots, researchIdeas } from '../storage/schema'
import type { Database, Store } from '../storage/store'
import { getWorkspace, ServiceError } from './drafts'

export const researchReferenceFields = {
  id: researchIdeas.id, title: researchIdeas.title, sourceUrl: researchIdeas.sourceUrl,
  niche: researchIdeas.niche, evidence: researchIdeas.evidence, postType: researchIdeas.postType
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

/** Ideas of a slot or of a draft. An archived draft gives its idea back, also when it fills a slot. */
function usedIdeas(db: Pick<Database, 'select'>, workspaceId: string): Set<string> {
  const active = isNull(contents.archivedAt)
  const drafts = db.select({ id: draftResearchIdeas.ideaId }).from(draftResearchIdeas)
    .innerJoin(contents, eq(contents.id, draftResearchIdeas.draftId)).where(and(eq(draftResearchIdeas.workspaceId, workspaceId), active)).all()
  const slots = db.select({ id: planSlots.ideaId }).from(planSlots)
    .leftJoin(contents, eq(contents.id, planSlots.draftId)).where(and(eq(planSlots.workspaceId, workspaceId), isNotNull(planSlots.ideaId), active)).all()
  return new Set([...drafts, ...slots].map(({ id }) => id!))
}

export function listResearchIdeas(store: Store, workspaceId: string): ResearchIdea[] {
  getWorkspace(store, workspaceId)
  const used = usedIdeas(store.db, workspaceId)
  return store.db.select(ideaFields).from(researchIdeas).where(eq(researchIdeas.workspaceId, workspaceId))
    .orderBy(desc(researchIdeas.createdAt), desc(researchIdeas.id)).all().map((idea) => ({ ...idea, used: used.has(idea.id) }))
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
    if (idea) return { kind: 'created', idea: { ...idea, used: false } }
    const existing = tx.select(ideaFields).from(researchIdeas).where(and(
      eq(researchIdeas.workspaceId, workspaceId), eq(researchIdeas.titleKey, titleKey), eq(researchIdeas.sourceKey, sourceKey)
    )).get()
    if (!existing) throw new ServiceError('NOT_FOUND', 'Research idea not found')
    return { kind: 'duplicate', idea: { ...existing, used: usedIdeas(tx, workspaceId).has(existing.id) } }
  }, { behavior: 'immediate' })
}

export function setResearchIdeaStatus(store: Store, workspaceId: string, id: string, status: IdeaStatus): ResearchIdea {
  const idea = store.db.update(researchIdeas).set({ status })
    .where(and(eq(researchIdeas.workspaceId, workspaceId), eq(researchIdeas.id, id))).returning(ideaFields).get()
  if (!idea) throw new ServiceError('NOT_FOUND', 'Research idea not found')
  return { ...idea, used: usedIdeas(store.db, workspaceId).has(idea.id) }
}
