// YIN-74: idea proposals. The provider is mocked; codex-protocol.test.ts and claude-turn.test.ts cover the wire format.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { NicheBriefFields } from '../../shared/niche'
import type { IdeaStatus } from '../../shared/research'
import { MAX_PROMPT_LENGTH } from '../agents/codex'
import { setSkillEnabled } from '../skills/catalog'
import { bundledSkillsRoot } from '../skills/registry'
import { openStore, type Store } from '../storage/store'
import { ensureWorkspace } from './drafts'
import { saveNicheBrief, setNicheDecision } from './niche-validation'
import { ideasPrompt, proposeIdeas } from './propose-ideas'
import { addResearchIdea, listResearchIdeas } from './research'

const brief: NicheBriefFields = {
  niche: 'Harbours', audience: 'Hobbyists', positioning: 'Practical', voice: 'Excluded voice', pillars: ['Light', 'Gear', 'Places'],
  formats: ['Quick lesson', 'Field notes', 'Before and after'].map((name) => ({ name, description: 'Excluded format', cadence: 'weekly' }))
}
const idea = { title: 'Why fog beats sunrise', kind: 'opinion', pillar: 'Light', evidence: 'The guide says fog softens contrast.', sourceUrl: 'https://example.test/fog' }
let folder: string
let store: Store
let workspace: string
let other: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'socialith-ideas-'))
  store = openStore(folder, join(import.meta.dirname, '../../../drizzle'))
  workspace = ensureWorkspace(store, 'Synthetic workspace').id
  other = ensureWorkspace(store, 'Other workspace').id
  saveNicheBrief(store, workspace, brief)
})
afterEach(() => { store.close(); rmSync(folder, { recursive: true, force: true }) })

function provider(answer: unknown, searched = true, status: 'completed' | 'cancelled' = 'completed') {
  return { start: vi.fn<Parameters<typeof proposeIdeas>[1]['start']>(async (_id, _request, _text, options) => {
    if (searched) options?.structured?.onSearch?.(idea.sourceUrl)
    options?.structured?.onAnswer(typeof answer === 'string' ? answer : JSON.stringify(answer))
    return status
  }) }
}
const propose = (session: ReturnType<typeof provider>, target = workspace) => proposeIdeas(store, session, crypto.randomUUID(), target, 'en')
const save = (title: string, status: IdeaStatus = 'saved', target = workspace) =>
  addResearchIdea(store, target, { title, status, niche: 'Harbours', evidence: 'Excluded evidence', sourceUrl: 'https://excluded.example.test/' })

it('sends the brief and every existing title of the active workspace, with web search and no tools', async () => {
  save('Saved idea')
  save('Archived idea', 'archived')
  save('Foreign idea', 'saved', other)
  saveNicheBrief(store, other, { ...brief, niche: 'Foreign niche' })
  const session = provider({ ideas: [idea] })
  await propose(session)
  const [, request, , options] = session.start.mock.calls[0]!
  expect(request).toMatchObject({ workspaceId: workspace, tools: [] })
  expect(options?.structured).toMatchObject({ webSearch: true, outputSchema: { required: ['ideas'] } })
  expect(request.prompt).toContain('Existing ideas: ["Archived idea","Saved idea"]')
  expect(request.prompt).toContain('Niche brief: {"niche":"Harbours","audience":"Hobbyists","positioning":"Practical","pillars":["Light","Gear","Places"]}')
  expect(request.prompt).not.toMatch(/Foreign|Excluded|excluded/)
})

it('leaves the rules of ig-plan out when the operator turned the skill off', async () => {
  const session = provider({ ideas: [idea] })
  await propose(session)
  setSkillEnabled(store, await bundledSkillsRoot(), { sourceId: 'instagram-agent-skill', skillName: 'ig-plan' }, false)
  expect(await propose(session)).toMatchObject({ status: 'completed' })
  const [on, off] = session.start.mock.calls.map(([, { prompt }]) => prompt!)
  for (const rule of ['An angle, not a topic', 'Mix them, with teach and opinion most often']) {
    expect(on).toContain(rule)
    expect(off).not.toContain(rule)
  }
  expect(off).toContain('kind: ')
})

it('returns checked ideas and saves nothing', async () => {
  save('Known  Idea', 'archived')
  const untraced = { ...idea, title: 'Pack one lens', kind: 'teach', pillar: 'Gear', sourceUrl: 'https://example.test/lens' }
  const result = await propose(provider({ ideas: [
    idea, { ...idea, title: 'WHY FOG beats sunrise' }, { ...idea, title: 'known idea' }, untraced,
    { ...idea, title: 'Wrong pillar', pillar: 'light' }, { ...idea, title: 'Wrong kind', kind: 'viral' },
    { ...idea, title: 'Unsafe source', sourceUrl: 'http://example.test/' }, { ...idea, title: 'Hidden \u202E text' }, { ...idea, title: 'No evidence', evidence: ' ' }
  ] }))
  expect(result).toEqual({ status: 'completed', ideas: [{ ...idea, sourceInSearchTrace: true }, { ...untraced, sourceInSearchTrace: false }] })
  expect(listResearchIdeas(store, workspace)).toHaveLength(1)
})

it('keeps at most 10 ideas', async () => {
  const result = await propose(provider({ ideas: Array.from({ length: 12 }, (_, index) => ({ ...idea, title: `Idea ${index}` })) }))
  expect(result.status === 'completed' && result.ideas.map(({ title }) => title)).toEqual(Array.from({ length: 10 }, (_, index) => `Idea ${index}`))
})

it('tells an unusable answer from one with nothing new', async () => {
  save(idea.title)
  const cases = [
    [provider({ ideas: [{ ...idea, title: 'New' }] }, false), 'invalid_result'], [provider('unstructured'), 'invalid_result'],
    [provider({ ideas: [{ ...idea, pillar: 'Other' }] }), 'invalid_result'], [provider({ ideas: [] }), 'no_results'],
    [provider({ ideas: [idea] }), 'no_results'], [provider({ ideas: [idea] }, true, 'cancelled'), 'cancelled']
  ] as const
  for (const [session, status] of cases) expect(await propose(session)).toEqual({ status })
})

it('starts no turn without a brief or with a No-go one', async () => {
  const session = provider({ ideas: [idea] })
  expect(await propose(session, other)).toEqual({ status: 'no_brief' })
  setNicheDecision(store, workspace, 'no_go', '')
  expect(await propose(session)).toEqual({ status: 'no_go' })
  await expect(propose(session, crypto.randomUUID())).rejects.toThrow()
  expect(session.start).not.toHaveBeenCalled()
})

it('drops the oldest titles until the prompt fits, and saves an idea with the longest niche of a brief', () => {
  const prompt = ideasPrompt(brief, Array.from({ length: 300 }, (_, index) => `${index} `.padEnd(160, 'x')), 'it', 'claude')
  expect(prompt.length).toBeLessThanOrEqual(MAX_PROMPT_LENGTH)
  expect(prompt).toContain('"0 xxx')
  expect(prompt).not.toContain('"299 xxx')
  expect(addResearchIdea(store, workspace, { title: 'Long', niche: 'n'.repeat(200), evidence: 'E', sourceUrl: idea.sourceUrl, status: 'saved' }).kind).toBe('created')
})
