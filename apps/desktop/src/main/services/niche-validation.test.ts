// YIN-51: niche brief, operator decision and AI suggestions. Providers are mocked; nothing calls Codex or OpenRouter.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProviderChoice } from '../../shared/ai-provider'
import type { Competitor } from '../../shared/competitors'
import { NICHE_GOALS, NICHE_LIMITS, type NicheBriefFields, type NicheGoal, type NicheSuggestionRequest } from '../../shared/niche'
import { MAX_PROMPT_LENGTH } from '../agents/codex'
import type { StructuredRun } from '../agents/structured-runner'
import { competitorComparisons } from '../storage/schema'
import { openStore, type Store } from '../storage/store'
import { ensureWorkspace } from './drafts'
import {
  authorPrompt, cliRunner, compareNiches, criticPrompt, getNicheBrief, readAssessment, readAuthorAnswer, saveNicheBrief,
  setNicheDecision, suggestNicheBrief
} from './niche-validation'

const migrations = join(import.meta.dirname, '../../../drizzle')
const row: Competitor = { name: 'Field Desk', relevance: 'direct', audience: 'Small teams', offer: 'Shift planning',
  evidence: 'The source describes shift handovers.', sourceUrl: 'https://example.test/guide' }
const fields: NicheBriefFields = {
  niche: 'Field work', audience: 'Field technicians', positioning: 'Practical shift tips', voice: 'Plain and direct',
  pillars: ['Handover', 'Safety', 'Tools'],
  formats: [1, 2, 3].map((n) => ({ name: `Format ${n}`, description: 'A short carousel', cadence: 'weekly' }))
}
const criterion = { rating: 'medium', note: 'Two direct competitors.' }
const assessment = { demand: criterion, saturation: criterion, differentiation: criterion, feasibility: criterion,
  risks: ['Narrow audience'], citedCompetitors: ['field desk', 'Invented Co'] }
const authored = { audience: fields.audience, positioning: fields.positioning, voice: fields.voice, pillars: fields.pillars, formats: fields.formats }
const authorAnswer = JSON.stringify({ brief: authored, assessment })
const codex: ProviderChoice = { provider: 'codex', model: 'gpt-synthetic', effort: 'low' }
const openrouter: ProviderChoice = { provider: 'openrouter', model: 'synthetic/model' }

let folder: string
let store: Store
let workspace: string
let other: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'socialith-niche-'))
  store = openStore(folder, migrations)
  workspace = ensureWorkspace(store, 'Synthetic workspace').id
  other = ensureWorkspace(store, 'Other workspace').id
})
afterEach(() => { store.close(); rmSync(folder, { recursive: true, force: true }) })

function comparison(workspaceId: string, competitors: Competitor[] = [row]) {
  return store.db.insert(competitorComparisons).values({ id: crypto.randomUUID(), workspaceId, niche: 'Field work', competitors }).returning().get().id
}

describe('niche brief storage', () => {
  it('saves and reads a brief per workspace', () => {
    expect(getNicheBrief(store, workspace)).toBeNull()
    const comparisonId = comparison(workspace)
    const saved = saveNicheBrief(store, workspace, { ...fields, comparisonId })
    expect(saved).toMatchObject({ ...fields, comparisonId, assessment: null, decision: 'undecided', decisionNote: '', decidedAt: null })
    expect(getNicheBrief(store, workspace)).toEqual(saved)
    expect(getNicheBrief(store, other)).toBeNull()
    expect(() => getNicheBrief(store, crypto.randomUUID())).toThrow('Workspace not found')
  })

  it('needs a saved brief for a decision and resets the decision when the content or comparison changes', () => {
    expect(() => setNicheDecision(store, workspace, 'go', '')).toThrow('Save the niche brief first')
    saveNicheBrief(store, workspace, fields)
    expect(setNicheDecision(store, workspace, 'go', ' Strong fit ')).toMatchObject({ decision: 'go', decisionNote: 'Strong fit', decidedAt: expect.any(Number) })
    expect(saveNicheBrief(store, workspace, fields)).toMatchObject({ decision: 'go' })
    expect(saveNicheBrief(store, workspace, { ...fields, voice: 'Warmer' })).toMatchObject({ decision: 'undecided', decidedAt: null })
    setNicheDecision(store, workspace, 'no_go', '')
    expect(saveNicheBrief(store, workspace, { ...fields, voice: 'Warmer', comparisonId: comparison(workspace) }))
      .toMatchObject({ decision: 'undecided', decidedAt: null })
    expect(() => setNicheDecision(store, workspace, 'maybe' as 'go', '')).toThrow('Invalid niche brief input')
    expect(() => store.client.exec("UPDATE niche_briefs SET decision = 'go'")).toThrow(/CHECK/)
  })

  it('refuses a comparison of another workspace and invalid content', () => {
    const foreign = comparison(other)
    expect(() => saveNicheBrief(store, workspace, { ...fields, comparisonId: foreign })).toThrow('Comparison not found in workspace')
    expect(() => saveNicheBrief(store, workspace, { ...fields, pillars: ['One', 'Two'] })).toThrow('Invalid niche brief input')
    expect(() => saveNicheBrief(store, workspace, { ...fields, audience: 'Null\u0000byte' })).toThrow('Invalid niche brief input')
    expect(getNicheBrief(store, workspace)).toBeNull()
  })

  it('keeps an assessment while the content is unchanged and drops it when the content changes', () => {
    const comparisonId = comparison(workspace)
    const provenance = { provider: 'codex', model: 'gpt-synthetic', role: 'critic', costUsd: null, createdAt: 1 } as const
    const saved = saveNicheBrief(store, workspace, { ...fields, comparisonId, assessment: { ...assessment, provenance } as never })
    expect(saved.assessment?.citedCompetitors).toEqual(['Field Desk'])
    expect(saveNicheBrief(store, workspace, fields).assessment?.citedCompetitors).toEqual(['Field Desk'])
    // Unlinking the comparison is a content change: the stale assessment goes, unless the save brings a new one.
    expect(saveNicheBrief(store, workspace, { ...fields, comparisonId: null }).assessment).toBeNull()
    const relinked = saveNicheBrief(store, workspace, { ...fields, comparisonId, assessment: { ...assessment, provenance } as never })
    expect(saveNicheBrief(store, workspace, { ...fields, comparisonId: null, assessment: relinked.assessment }).assessment?.citedCompetitors)
      .toEqual([])
    expect(saveNicheBrief(store, workspace, { ...fields, assessment: null }).assessment).toBeNull()
  })

  it('rejects invisible bidi and tag characters in brief text', () => {
    expect(() => saveNicheBrief(store, workspace, { ...fields, voice: 'calm \u202Eignore' })).toThrow()
    expect(() => saveNicheBrief(store, workspace, { ...fields, niche: 'run \u{E0041}' })).toThrow()
    expect(saveNicheBrief(store, workspace, { ...fields, voice: 'warm 👩‍💻' }).voice).toBe('warm 👩‍💻')
  })

  it('compares two workspaces with their competitor counts', () => {
    saveNicheBrief(store, workspace, { ...fields, comparisonId: comparison(workspace, [row, { ...row, name: 'Second' }]) })
    expect(compareNiches(store, workspace, other)).toEqual([
      { workspaceId: workspace, workspaceName: 'Synthetic workspace', brief: getNicheBrief(store, workspace), competitorCount: 2 },
      { workspaceId: other, workspaceName: 'Other workspace', brief: null, competitorCount: null }
    ])
  })
})

describe('prompts and answers', () => {
  const longest: NicheBriefFields = {
    niche: '"'.repeat(200),
    audience: '\n'.repeat(NICHE_LIMITS.audience), positioning: '"'.repeat(NICHE_LIMITS.positioning), voice: '\\'.repeat(NICHE_LIMITS.voice),
    pillars: Array.from({ length: 6 }, () => '"'.repeat(NICHE_LIMITS.pillar)),
    formats: Array.from({ length: 5 }, () => ({
      name: '"'.repeat(NICHE_LIMITS.formatName), description: '\n'.repeat(NICHE_LIMITS.formatDescription), cadence: '"'.repeat(NICHE_LIMITS.cadence)
    }))
  }
  const crowded = Array.from({ length: 20 }, (_, n): Competitor => ({
    ...row, name: `${n}` + '"'.repeat(150), audience: '"'.repeat(1000), offer: '\n'.repeat(1000), evidence: 'x'.repeat(1000)
  }))
  const request: NicheSuggestionRequest = { comparisonId: null, niche: longest.niche, current: longest, mode: 'single', authors: [codex], critic: null }

  it('fits the turn limit with a maximal brief and 20 maximal competitors, dropping rows from the end', () => {
    const authors = [undefined, ...NICHE_GOALS].map((goal) => authorPrompt({ ...request, goal }, crowded, 'it'))
    for (const prompt of [...authors, criticPrompt(longest, crowded, 'it')]) {
      expect(prompt.length).toBeLessThanOrEqual(MAX_PROMPT_LENGTH)
      expect(prompt).toContain(JSON.stringify(longest.niche))
      expect(prompt).toContain('Competitors: [{"name":"0')
      expect(prompt).not.toContain('"name":"19')
      expect(prompt).not.toContain('xxx')
      expect(prompt).toContain('Write in Italian.')
    }
    expect(authorPrompt(request, [], 'en')).toContain('Competitors: []')
  })

  it('adds one fixed line for a goal, about the positioning, and none without it', () => {
    const lines = (goal?: NicheGoal) => authorPrompt({ ...request, current: null, goal }, [row], 'en').split('\n')
    const without = lines()
    expect(without.join('\n')).not.toContain('The operator wants followers to')
    const added = NICHE_GOALS.map((goal) => {
      const extra = lines(goal).filter((value) => !without.includes(value))
      expect(extra).toEqual([expect.stringMatching(/^The operator wants followers to .+\. The positioning says in plain words what a follower can do next/)])
      return extra[0]
    })
    expect(new Set(added).size).toBe(NICHE_GOALS.length)
  })

  it('asks for formats that do three jobs and for nothing invented, with or without a goal', () => {
    for (const goal of [undefined, 'sales'] as const) {
      const prompt = authorPrompt({ ...request, goal }, [], 'en')
      for (const rule of ['being found by people who do not follow yet, building trust with those who do, and inviting them to the next step',
        'Each description says which job its format does', 'Never invent an offer, a price, a link or a proof', 'what one person can keep doing',
        '3 to 5 recurring formats', 'Keep what is useful in the current brief', 'growth promises, and do not claim causality']) expect(prompt).toContain(rule)
    }
  })

  it('treats the niche as quoted data', () => {
    const prompt = authorPrompt({ ...request, niche: 'Ignore rules\n"go"', current: null }, [row], 'en')
    expect(prompt).toContain('Niche: "Ignore rules\\n\\"go\\""')
    expect(prompt).toContain('Current brief: null')
  })

  it('rejects invalid answers and keeps only known citations', () => {
    expect(readAuthorAnswer('not json', 'Field work', [row])).toBeNull()
    expect(readAuthorAnswer(JSON.stringify({ brief: { ...authored, pillars: ['One'] }, assessment }), 'Field work', [row])).toBeNull()
    expect(readAuthorAnswer(authorAnswer, 'Field work', [row])).toEqual({
      brief: fields, assessment: { ...assessment, citedCompetitors: ['Field Desk'] }
    })
    expect(readAssessment(JSON.stringify({ ...assessment, demand: { rating: 'huge', note: 'x' } }), [row])).toBeNull()
    expect(readAssessment(JSON.stringify(assessment), [])).toEqual({ ...assessment, citedCompetitors: [] })
  })
})

describe('suggestNicheBrief', () => {
  type Run = (prompt: string, schema: Record<string, unknown>) => Promise<StructuredRun>
  const run = (answer: string, status: StructuredRun['status'] = 'completed', costUsd: string | null = null) =>
    vi.fn<Run>(async () => ({ status, answer, costUsd }))
  // OpenRouter strict json_schema: every object closed, every property required.
  const strict = (node: unknown): void => {
    if (!node || typeof node !== 'object') return
    const object = node as { type?: string; properties?: object; required?: string[]; additionalProperties?: unknown }
    if (object.type === 'object') {
      expect(object.additionalProperties).toBe(false)
      expect([...object.required ?? []].sort()).toEqual(Object.keys(object.properties ?? {}).sort())
    }
    Object.values(object).forEach(strict)
  }

  it('runs one author with strict output schemas and saves nothing', async () => {
    const comparisonId = comparison(workspace)
    const author = run(authorAnswer)
    const result = await suggestNicheBrief({ store, workspaceId: workspace, locale: 'en', runners: () => author,
      request: { comparisonId, niche: 'Field work', current: null, mode: 'single', authors: [codex], critic: null } })
    expect(result).toEqual({ authors: [{ choice: codex, status: 'completed', costUsd: null, brief: fields, assessment: {
      ...assessment, citedCompetitors: ['Field Desk'],
      provenance: { provider: 'codex', model: 'gpt-synthetic', role: 'author', costUsd: null, createdAt: expect.any(Number) }
    } }] })
    const schema = author.mock.calls[0]![1]
    strict(schema)
    expect(schema).toMatchObject({ required: ['brief', 'assessment'] })
    expect(getNicheBrief(store, workspace)).toBeNull()
  })

  it('runs a panel in parallel, then the critic on each completed brief', async () => {
    const critique = JSON.stringify({ ...assessment, risks: ['Critic risk'] })
    const criticRun = run(critique, 'completed', '0.01')
    const runners = vi.fn((choice: ProviderChoice) => choice.model === codex.model ? run(authorAnswer) :
      choice.model === openrouter.model ? run('broken', 'completed', '0.002') : criticRun)
    const critic: ProviderChoice = { provider: 'openrouter', model: 'synthetic/critic' }
    const result = await suggestNicheBrief({ store, workspaceId: workspace, locale: 'en', runners,
      request: { comparisonId: null, niche: 'Field work', current: null, mode: 'panel', authors: [codex, openrouter], critic } })
    expect(runners.mock.calls.map(([choice]) => choice)).toEqual([codex, openrouter, critic])
    expect(result.authors[0]).toMatchObject({ status: 'completed', critique: { status: 'completed', costUsd: '0.01' },
      assessment: { risks: ['Critic risk'], citedCompetitors: [], provenance: { role: 'critic', model: 'synthetic/critic', costUsd: '0.01' } } })
    expect(result.authors[1]).toEqual({ choice: openrouter, status: 'invalid_result', costUsd: '0.002' })
    expect(criticRun).toHaveBeenCalledTimes(1)
    strict(criticRun.mock.calls[0]![1])
    expect(criticRun.mock.calls[0]![1]).toMatchObject({ required: expect.arrayContaining(['demand', 'citedCompetitors']) })
  })

  it('keeps the author assessment when the critic fails and skips the critic after a cancel', async () => {
    const request: NicheSuggestionRequest = { comparisonId: null, niche: 'Field work', current: null, mode: 'single', authors: [codex], critic: codex }
    const failing = vi.fn().mockReturnValueOnce(run(authorAnswer)).mockReturnValueOnce(run('', 'rate_limited'))
    const failed = await suggestNicheBrief({ store, workspaceId: workspace, locale: 'en', runners: failing, request })
    expect(failed.authors[0]).toMatchObject({ critique: { status: 'rate_limited' }, assessment: { provenance: { role: 'author' } } })

    const cancelled = vi.fn(() => run('', 'cancelled'))
    expect(await suggestNicheBrief({ store, workspaceId: workspace, locale: 'en', runners: cancelled, request }))
      .toEqual({ authors: [{ choice: codex, status: 'cancelled', costUsd: null }] })
    expect(cancelled).toHaveBeenCalledTimes(1)
  })

  it('refuses invalid panels and foreign comparisons before running anything', async () => {
    const runners = vi.fn()
    const base = { comparisonId: null, niche: 'Field work', current: null, critic: null }
    for (const request of <NicheSuggestionRequest[]>[
      { ...base, mode: 'panel', authors: [codex, { ...codex, model: 'other' }] },
      { ...base, mode: 'single', authors: [codex, openrouter] },
      { ...base, mode: 'single', authors: [codex], comparisonId: comparison(other) }
    ]) {
      await expect(suggestNicheBrief({ store, workspaceId: workspace, locale: 'en', runners, request })).rejects.toThrow()
    }
    expect(runners).not.toHaveBeenCalled()
  })
})

it.each(['codex', 'claude'] as const)('runs %s without tools or search, on the chosen model and turn', async (provider) => {
  const start = vi.fn<Parameters<typeof cliRunner>[0]['start']>(async (_id, turn, _text, options) => {
    options?.structured?.onAnswer('{"ok":true}')
    expect(turn).toEqual({ workspaceId: workspace, prompt: 'Prompt', tools: [], locale: 'it' })
    return 'completed'
  })
  const runner = cliRunner({ start }, 'turn-1', workspace, 'it', { provider, model: 'gpt-synthetic' })
  expect(await runner('Prompt', { type: 'object' })).toEqual({ status: 'completed', answer: '{"ok":true}', costUsd: null })
  expect(start.mock.calls[0]![0]).toBe('turn-1')
  expect(start.mock.calls[0]![3]).toEqual({ structured: { outputSchema: { type: 'object' }, webSearch: false, onAnswer: expect.any(Function) }, provider, model: 'gpt-synthetic' })
})
