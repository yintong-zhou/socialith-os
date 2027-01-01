import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { filterResearchIdeas, type IdeaInput } from '../../shared/research'
import { openStore, type Store } from '../storage/store'
import { archiveDraft, ensureWorkspace, restoreDraft } from './drafts'
import { addResearchIdea, listResearchIdeas, setResearchIdeaStatus } from './research'
import { createStudioDraft } from './studio'

const migrations = join(import.meta.dirname, '../../../drizzle')
const fixture: IdeaInput = {
  title: 'Trail checklist', sourceUrl: 'https://example.test/guide?q=day%20hike', niche: 'Hiking',
  evidence: 'Readers asked what to bring on a short loop.', status: 'saved', postType: 'carousel'
}
let directory: string
let store: Store

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'socialith-research-'))
  store = openStore(directory, migrations)
})

afterEach(() => {
  if (store.client.isOpen) store.close()
  rmSync(directory, { recursive: true, force: true })
})

it('deduplicates ideas per workspace without overwriting existing evidence or status', () => {
  const first = ensureWorkspace(store, 'First workspace').id
  const second = ensureWorkspace(store, 'Second workspace').id
  const saved = addResearchIdea(store, first, fixture)
  expect(saved).toMatchObject({ kind: 'created', idea: fixture })
  const duplicate = addResearchIdea(store, first, {
    ...fixture, title: ' TRAIL  checklist ', sourceUrl: 'https://EXAMPLE.test/guide?q=day+hike&utm_medium=feed#overview',
    evidence: 'Different notes', status: 'archived', postType: 'reel'
  })
  expect(duplicate).toEqual({ ...saved, kind: 'duplicate' })
  expect(addResearchIdea(store, first, { ...fixture, title: 'Boot care' }).kind).toBe('created')
  expect(addResearchIdea(store, first, { ...fixture, sourceUrl: 'https://example.test/guide?q=boots' }).kind).toBe('created')
  expect(addResearchIdea(store, second, fixture).kind).toBe('created')
  expect(listResearchIdeas(store, first)).toHaveLength(3)
  expect(listResearchIdeas(store, second)).toHaveLength(1)
})

it('leaves the post type of an idea undecided when nobody chose one, also for an idea saved before the column existed', () => {
  store.close()
  const older = join(directory, 'older-migrations')
  for (const name of readdirSync(migrations)) if (!name.endsWith('_idea_post_type')) cpSync(join(migrations, name), join(older, name), { recursive: true })
  const data = join(directory, 'older-store')
  store = openStore(data, older)
  const { id } = ensureWorkspace(store, 'Older workspace')
  store.client.prepare("INSERT INTO research_ideas (id, workspace_id, title, title_key, source_url, source_key, niche, evidence, status, created_at) VALUES ('old', ?, 'Old', 'old', 's', 's', 'n', 'e', 'saved', 1)").run(id)
  store.close()
  store = openStore(data, migrations)
  addResearchIdea(store, id, { ...fixture, postType: undefined })
  expect(listResearchIdeas(store, id).map(({ title, postType }) => [title, postType])).toEqual([[fixture.title, null], ['Old', null]])
  expect(() => addResearchIdea(store, id, { ...fixture, title: 'Wrong type', postType: 'story' as 'reel' })).toThrow()
})

it('persists workspace-scoped status changes and filters by query, niche and status', () => {
  const first = ensureWorkspace(store, 'Field Notes').id
  const second = ensureWorkspace(store, 'Second workspace').id
  const saved = addResearchIdea(store, first, fixture)
  if (saved.kind !== 'created') throw new Error('Expected a new idea')
  expect(() => setResearchIdeaStatus(store, second, saved.idea.id, 'archived')).toThrow('Research idea not found')
  expect(setResearchIdeaStatus(store, first, saved.idea.id, 'shortlisted').status).toBe('shortlisted')
  store.close()
  store = openStore(directory, migrations)
  const ideas = listResearchIdeas(store, first)
  expect(filterResearchIdeas(ideas, 'TRAIL  loop example.test', 'hiking', 'shortlisted')).toEqual([
    { ...saved.idea, status: 'shortlisted' }
  ])
  expect(filterResearchIdeas(ideas, 'trail', 'hiking', 'saved')).toEqual([])
  expect(filterResearchIdeas(ideas, 'trail', 'gardening', '')).toEqual([])
  expect(listResearchIdeas(store, second)).toEqual([])
})

it('marks an idea as used while a draft that is not archived comes from it', () => {
  const workspaceId = ensureWorkspace(store, 'Field Notes').id
  const other = ensureWorkspace(store, 'Second workspace').id
  const saved = addResearchIdea(store, workspaceId, fixture)
  addResearchIdea(store, other, fixture)
  if (saved.kind !== 'created') throw new Error('Expected a new idea')
  const used = (workspace = workspaceId) => listResearchIdeas(store, workspace).map((idea) => idea.used)
  expect([saved.idea.used, ...used()]).toEqual([false, false])
  const { id } = createStudioDraft(store, workspaceId, { platform: 'instagram', format: null, caption: 'Synthetic', script: '', assetIds: [] }, saved.idea.id)
  expect(used()).toEqual([true])
  expect(used(other)).toEqual([false])
  expect(setResearchIdeaStatus(store, workspaceId, saved.idea.id, 'shortlisted').used).toBe(true)
  expect(addResearchIdea(store, workspaceId, fixture)).toMatchObject({ kind: 'duplicate', idea: { used: true } })
  archiveDraft(store, workspaceId, id)
  expect(used()).toEqual([false])
  restoreDraft(store, workspaceId, id)
  expect(used()).toEqual([true])
})

it('rejects source links the app cannot safely open', () => {
  const workspaceId = ensureWorkspace(store, 'Field Notes').id
  for (const sourceUrl of ['http://example.test', 'https://user:pass@example.test', 'file:///local']) {
    expect(addResearchIdea(store, workspaceId, { ...fixture, sourceUrl })).toEqual({ kind: 'invalidSource' })
  }
  expect(listResearchIdeas(store, workspaceId)).toEqual([])
})
