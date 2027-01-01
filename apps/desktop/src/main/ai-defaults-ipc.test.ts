// YIN-67, YIN-68: saved defaults and section choices reach the Codex turns of features without a model picker. The Codex process is mocked.
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'
import { upcomingWeeks } from '../shared/plan'
import type { RunActivity } from '../shared/activity'

const runTurn = vi.fn()
const runClaude = vi.fn()
const missingPages = vi.fn<(addresses: readonly string[]) => Promise<string[]>>()
const app = vi.hoisted(() => ({ isPackaged: false, on: () => {} }))
vi.mock('electron', () => ({ app, dialog: {} }))
vi.mock('./agents/claude-turn', () => ({ runClaudeTurn: (...args: unknown[]) => runClaude(...args) }))
vi.mock('./agents/codex', async (original) => ({
  ...await original<typeof import('./agents/codex')>(), runWorkspaceCodexTurn: (...args: unknown[]) => runTurn(...args)
}))
vi.mock('./services/source-check', () => ({ missingPages: (addresses: readonly string[]) => missingPages(addresses) }))
const { registerAgent } = await import('./agent-ipc')
const { registerContentAi } = await import('./content-ai-ipc')
const { openStore } = await import('./storage/store')
const { ensureWorkspace } = await import('./services/drafts')
const { saveNicheBrief } = await import('./services/niche-validation')
const { workspaces } = await import('./storage/schema')
const { setSkillEnabled } = await import('./skills/catalog')
const { bundledSkillsRoot } = await import('./skills/registry')
const { createRunTracker } = await import('./services/run-tracker')

const none = { codex: null, claude: null, openRouter: null, sections: { research: null, contentStudio: null, strategy: null, troubleshooting: null } }
const origin = 'app://renderer'
const event = {
  senderFrame: { url: origin + '/index.html', parent: null },
  sender: Object.assign(new EventEmitter(), { isDestroyed: () => false, send: () => {} })
}
const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>()
const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!(event, ...args)
function register(): void {
  const ipc = { handle: (channel: string, fn: never) => handlers.set(channel, fn) } as never
  const sessions = registerAgent(ipc, [origin], store, () => null, folder, runs)
  // No key: nothing here may reach OpenRouter.
  registerContentAi(ipc, [origin], store, () => null, sessions, { isConfigured: async () => false } as never, runs)
}
let folder: string
let store: ReturnType<typeof openStore>
let workspaceId: string
let runs: ReturnType<typeof createRunTracker>
let published: RunActivity[]

beforeEach(() => {
  runTurn.mockReset().mockResolvedValue('model_unavailable')
  runClaude.mockReset().mockResolvedValue('rate_limited')
  app.isPackaged = false
  folder = mkdtempSync(join(tmpdir(), 'socialith-defaults-ipc-'))
  writeFileSync(join(folder, 'agent-settings.json'), JSON.stringify({ executable: join(folder, 'codex.exe') }))
  writeFileSync(join(folder, 'claude-settings.json'), JSON.stringify({ executable: join(folder, 'claude.exe') }))
  store = openStore(folder, join(import.meta.dirname, '../../drizzle'))
  workspaceId = ensureWorkspace(store, 'Synthetic workspace').id
  published = []
  runs = createRunTracker({ store, publish: (activity) => published.push(activity) })
  register()
})
afterEach(() => { store.close(); rmSync(folder, { recursive: true, force: true }) })

const research = () => call(IPC.researchCompetitors, crypto.randomUUID(), workspaceId, 'Field work', 'en')
const turn = (prompt?: string) => call(IPC.startAgentTurn, crypto.randomUUID(), { workspaceId, prompt, tools: [], locale: 'en' })
const lastInput = () => runTurn.mock.lastCall?.[2]

it('tracks the resolved Research model and forwards progress under the renderer id', async () => {
  await call(IPC.saveAiDefaults, { sections: { research: { provider: 'claude', model: 'claude-synthetic', effort: null } } })
  runClaude.mockImplementation(async (_settings, _input, { onStep }) => { onStep('searching', { query: 'synthetic query' }); return 'rate_limited' })
  const id = crypto.randomUUID()
  await call(IPC.researchCompetitors, id, workspaceId, 'Field work', 'en')
  expect(published.at(-1)).toMatchObject({
    id, kind: 'competitors', workspaceId, provider: 'claude', model: 'claude-synthetic', outcome: 'failed',
    entries: [{ step: 'preparing' }, { step: 'starting' }, { step: 'searching', query: 'synthetic query' }]
  })
  expect(JSON.stringify(runs.list(workspaceId).recent)).not.toContain('synthetic query')
})

it('cancels the running turn through the tracker', async () => {
  runTurn.mockImplementation((_store, _settings, _input, { signal }) =>
    new Promise((resolve) => signal.addEventListener('abort', () => resolve('cancelled'))))
  const id = crypto.randomUUID()
  const result = call(IPC.researchCompetitors, id, workspaceId, 'Field work', 'en')
  await vi.waitFor(() => expect(runTurn).toHaveBeenCalled())
  runs.cancel(id)
  expect(await result).toEqual({ status: 'cancelled' })
  expect(runs.list(workspaceId).recent[0]).toMatchObject({ id, outcome: 'cancelled' })
})

it('starts no CLI when cancelled as the tracked request is being prepared', async () => {
  const id = crypto.randomUUID()
  runs = createRunTracker({ store, publish: (activity) => { if (!activity.outcome) runs.cancel(id) } })
  register()
  expect(await call(IPC.researchCompetitors, id, workspaceId, 'Field work', 'en')).toEqual({ status: 'cancelled' })
  expect(runTurn).not.toHaveBeenCalled()
  expect(runs.list(workspaceId).recent[0]?.outcome).toBe('cancelled')
})

it('leaves model listing and prompt-free sign-in checks untracked', async () => {
  await call(IPC.listGenerationModels, crypto.randomUUID(), workspaceId, 'codex', 'en')
  await turn()
  expect(runTurn).toHaveBeenCalledTimes(2)
  expect(published).toEqual([])
  expect(runs.list(workspaceId)).toEqual({ active: [], recent: [] })
})

it('tracks content generation with the explicit picker choice', async () => {
  await call(IPC.saveAiDefaults, { sections: { contentStudio: { provider: 'codex', model: 'gpt-default', effort: null } } })
  const id = crypto.randomUUID()
  const request = {
    platform: 'instagram', format: 'image', tone: 'friendly', choice: { provider: 'claude', model: 'claude-picked' },
    fields: ['title'], brief: 'Synthetic post', ideaId: null, slotId: null, imageIds: [], current: { title: '', description: '', hashtags: '' }
  }
  expect(await call(IPC.generateContentFields, id, workspaceId, request, 'en')).toEqual({ status: 'rate_limited' })
  expect(published.at(-1)).toMatchObject({ id, kind: 'contentFields', workspaceId, provider: 'claude', model: 'claude-picked', outcome: 'failed' })
  expect(runTurn).not.toHaveBeenCalled()
})

it('records the skills the prompt really followed, read when the run starts', async () => {
  const request = {
    platform: 'instagram', format: 'reel', tone: 'friendly', choice: { provider: 'codex', model: 'gpt-synthetic' },
    fields: ['title'], brief: 'Synthetic post', ideaId: null, slotId: null, imageIds: [], current: { title: '', description: '', hashtags: '' }
  }
  const generate = async () => {
    await call(IPC.generateContentFields, crypto.randomUUID(), workspaceId, request, 'en')
    const { prompt } = lastInput() as { prompt: string }
    return { skills: published.at(-1)!.skills, caption: prompt.includes('do not write a second one'), human: prompt.includes('Plain writing') }
  }
  expect(await generate()).toEqual({ skills: ['ig-caption', 'ig-human'], caption: true, human: true })
  setSkillEnabled(store, await bundledSkillsRoot(), { sourceId: 'instagram-agent-skill', skillName: 'ig-human' }, false)
  expect(await generate()).toEqual({ skills: ['ig-caption'], caption: true, human: false })
  // Competitor research follows no skill.
  await research()
  expect(published.at(-1)!.skills).toBeNull()
})

it('writes scenes with the skills of the format', async () => {
  const request = { choice: { provider: 'codex', model: 'gpt-synthetic' }, brief: 'Synthetic post', ideaId: null, slotId: null, script: false, voice: false, current: null }
  for (const [format, skill, rule] of [['reel', 'ig-reel', 'The first scene is the hook'], ['carousel', 'ig-carousel', 'The first is the cover']]) {
    await call(IPC.generateScenes, crypto.randomUUID(), workspaceId, { ...request, format }, 'en')
    expect(published.at(-1)).toMatchObject({ kind: 'scenes', workspaceId, provider: 'codex', model: 'gpt-synthetic', skills: [skill, 'ig-human'] })
    expect((lastInput() as { prompt: string }).prompt).toContain(rule)
  }
  await expect(call(IPC.generateScenes, crypto.randomUUID(), crypto.randomUUID(), { ...request, format: 'reel' }, 'en')).rejects.toThrow()
})

it('applies the saved Codex default to research and prompts, also after a restart, and reports a refusal', async () => {
  await call(IPC.saveAiDefaults, { codex: { model: 'gpt-synthetic', effort: 'high' } })
  register()
  expect(await call(IPC.readAiDefaults)).toEqual({ ...none, codex: { model: 'gpt-synthetic', effort: 'high' } })
  expect(await research()).toEqual({ status: 'model_unavailable' })
  expect(lastInput()).toMatchObject({ model: 'gpt-synthetic', effort: 'high' })
  await turn('Hi')
  expect(lastInput()).toMatchObject({ model: 'gpt-synthetic', effort: 'high' })
  expect(published.at(-1)).toMatchObject({ kind: 'chat', workspaceId, provider: 'codex', model: 'gpt-synthetic' })
  // A sign-in check has no turn to configure.
  await turn()
  expect(lastInput()).not.toHaveProperty('model')
})

it('sends no model without a default', async () => {
  await research()
  expect(lastInput()).not.toHaveProperty('model')
  expect(lastInput()).not.toHaveProperty('effort')
})

it('starts no run on another model when the defaults cannot be read', async () => {
  mkdirSync(join(folder, 'ai-defaults.json'))
  await expect(research()).rejects.toThrow('Request failed')
  await expect(turn('Hi')).rejects.toThrow('Request failed')
  expect(runTurn).not.toHaveBeenCalled()
})

it('gives Research its own model while conversation turns keep the Codex default', async () => {
  await call(IPC.saveAiDefaults, { codex: { model: 'gpt-synthetic', effort: 'high' } })
  await call(IPC.saveAiDefaults, { sections: { research: { provider: 'codex', model: 'gpt-research', effort: null } } })
  await research()
  expect(lastInput()).toMatchObject({ model: 'gpt-research' })
  // The effort of the default belongs to the default model only.
  expect(lastInput()).not.toHaveProperty('effort')
  await turn('Hi')
  expect(lastInput()).toMatchObject({ model: 'gpt-synthetic', effort: 'high' })
})

it('runs a Claude choice on Claude Code and never on Codex', async () => {
  await call(IPC.saveAiDefaults, { sections: { research: { provider: 'claude', model: 'claude-synthetic', effort: 'low' } } })
  expect(await research()).toEqual({ status: 'rate_limited' })
  expect(runTurn).not.toHaveBeenCalled()
  const [settings, input, observer] = runClaude.mock.lastCall!
  expect(settings).toEqual({ executable: join(folder, 'claude.exe'), configDir: join(folder, 'claude-home'), cwd: join(folder, 'claude-turns') })
  expect(input).toMatchObject({ model: 'claude-synthetic', effort: 'low', mcpTools: [] })
  expect(observer.structured).toMatchObject({ webSearch: true })
  // A conversation turn stays on Codex.
  await turn('Hi')
  expect(runClaude).toHaveBeenCalledTimes(1)
  expect(runTurn).toHaveBeenCalledTimes(1)
})

it('researches a brand with the Research choice while no workspace exists', async () => {
  store.db.delete(workspaces).run()
  const brand = { name: 'Fieldli', description: 'Plans shifts' }
  const researchBrand = (input: object = brand) => call(IPC.researchBrand, crypto.randomUUID(), input, 'en')
  await call(IPC.saveAiDefaults, { sections: { research: { provider: 'codex', model: 'gpt-research', effort: 'low' } } })
  expect(await researchBrand()).toEqual({ status: 'model_unavailable' })
  expect(lastInput()).toMatchObject({ model: 'gpt-research', effort: 'low', mcpTools: [] })
  expect(lastInput().workspaceId).toBeUndefined()
  await call(IPC.saveAiDefaults, { sections: { research: { provider: 'claude', model: 'claude-synthetic', effort: null } } })
  expect(await researchBrand()).toEqual({ status: 'rate_limited' })
  expect(runClaude.mock.lastCall![1]).toMatchObject({ model: 'claude-synthetic', mcpTools: [] })
  expect(published.at(-1)).toMatchObject({ kind: 'brand', workspaceId: null, provider: 'claude', model: 'claude-synthetic' })
  await expect(researchBrand({ ...brand, workspaceId })).rejects.toThrow('Invalid request')
  // A conversation turn from the renderer still needs a workspace.
  await expect(call(IPC.startAgentTurn, crypto.randomUUID(), { prompt: 'Hi', tools: [], locale: 'en' })).rejects.toThrow('Invalid request')
  expect(store.db.select().from(workspaces).all()).toEqual([])
  expect(runTurn).toHaveBeenCalledTimes(1)
  expect(runClaude).toHaveBeenCalledTimes(1)
})

it('proposes ideas with the Research choice, and only for a workspace with a brief', async () => {
  const evergreen = { period: null, comparisonId: null, reelIds: [] }
  const propose = (request: object = evergreen, language = 'en') => call(IPC.proposeIdeas, crypto.randomUUID(), workspaceId, request, language)
  await call(IPC.saveAiDefaults, { sections: { research: { provider: 'claude', model: 'claude-synthetic', effort: null } } })
  expect(await propose()).toEqual({ status: 'no_brief' })
  expect(runClaude).not.toHaveBeenCalled()
  saveNicheBrief(store, workspaceId, {
    niche: 'Harbours', audience: 'Hobbyists', positioning: 'Practical', voice: 'Calm', pillars: ['Light', 'Gear', 'Places'],
    formats: ['Quick lesson', 'Field notes', 'Before and after'].map((name) => ({ name, description: 'Synthetic', cadence: 'weekly' }))
  })
  expect(await propose()).toEqual({ status: 'rate_limited' })
  expect(runClaude.mock.lastCall![1]).toMatchObject({ workspaceId, model: 'claude-synthetic', mcpTools: [] })
  expect(runClaude.mock.lastCall![2].structured).toMatchObject({ webSearch: true })
  expect(published.at(-1)).toMatchObject({ kind: 'ideas', workspaceId, provider: 'claude', model: 'claude-synthetic', skills: ['ig-plan'] })
  expect(await propose({ ...evergreen, period: 15 })).toEqual({ status: 'rate_limited' })
  expect(published.at(-1)).toMatchObject({ kind: 'ideas', skills: ['ig-viral', 'ig-plan'] })
  expect(runTurn).not.toHaveBeenCalled()
  expect(runClaude).toHaveBeenCalledTimes(2)
  await expect(propose(evergreen, 'fr')).rejects.toThrow('Invalid request')
  for (const change of [{ period: 14 }, { comparisonId: 'mine' }, { reelIds: ['mine'] }, { reelIds: Array.from({ length: 11 }, () => crypto.randomUUID()) }, { brief: 'mine' }]) await expect(propose({ ...evergreen, ...change })).rejects.toThrow('Invalid request')
})

it('checks the sources of the last completed idea search once, and takes no address from the page', async () => {
  const sourceUrl = 'https://example.test/fog'
  const row = { title: 'Fog', evidence: 'The guide says so.', publishedOn: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10), sourceUrl }
  const idea = { ...row, kind: 'teach', pillar: 'Light', postType: 'image', postTypeReason: 'One fact.' }
  const other = ensureWorkspace(store, 'Other workspace').id
  for (const id of [workspaceId, other]) saveNicheBrief(store, id, {
    niche: 'Harbours', audience: 'Hobbyists', positioning: 'Practical', voice: 'Calm', pillars: ['Light', 'Gear', 'Places'],
    formats: ['Quick lesson', 'Field notes', 'Before and after'].map((name) => ({ name, description: 'Synthetic', cadence: 'weekly' }))
  })
  await call(IPC.saveAiDefaults, { sections: { research: { provider: 'claude', model: 'claude-synthetic', effort: null } } })
  const propose = async (workspace = workspaceId) => {
    const id = crypto.randomUUID()
    return [id, await call(IPC.proposeIdeas, id, workspace, { period: 30, comparisonId: null, reelIds: [] }, 'en')] as const
  }
  missingPages.mockReset().mockResolvedValue([sourceUrl])
  const [failed] = await propose()
  runClaude.mockImplementation(async (_settings, _input, { structured }) => {
    structured.onSearch(sourceUrl)
    structured.onAnswer(JSON.stringify({ trends: [{ ...row, sourceUrl: sourceUrl + '/trend' }], ideas: [idea] }))
    return 'completed'
  })
  const [first] = await propose()
  const [last, result] = await propose()
  expect(result).toMatchObject({ status: 'completed', ideas: [{ sourceUrl }] })
  await propose(other)
  for (const [workspace, turn] of [[workspaceId, failed], [workspaceId, first], [other, last], [crypto.randomUUID(), last]]) expect(await call(IPC.checkIdeaSources, workspace, turn)).toEqual([])
  expect(missingPages).not.toHaveBeenCalled()
  expect(await call(IPC.checkIdeaSources, workspaceId, last)).toEqual([sourceUrl])
  expect(missingPages.mock.calls).toEqual([[[sourceUrl, sourceUrl + '/trend']]])
  expect(await call(IPC.checkIdeaSources, workspaceId, last)).toEqual([])
  expect(missingPages).toHaveBeenCalledTimes(1)
  for (const extra of [[sourceUrl], [workspaceId, sourceUrl], [workspaceId, last, [sourceUrl]]]) await expect(call(IPC.checkIdeaSources, ...extra)).rejects.toThrow('Invalid request')
})

it('runs a week proposal on the chosen CLI, cancels it and refuses a malformed request', async () => {
  saveNicheBrief(store, workspaceId, {
    niche: 'Harbours', audience: 'Hobbyists', positioning: 'Practical', voice: 'Calm', pillars: ['Light', 'Gear', 'Places'],
    formats: ['Quick lesson', 'Field notes', 'Before and after'].map((name) => ({ name, description: 'Synthetic', cadence: 'weekly' }))
  })
  const week = { start: upcomingWeeks(new Date().toISOString().slice(0, 10), 1, 2)[1], period: 'week', timeZone: 'UTC', choice: { provider: 'claude', model: 'claude-synthetic' } }
  runClaude.mockImplementation((_settings, _input, { signal }) =>
    new Promise((resolve) => signal.addEventListener('abort', () => resolve('cancelled'))))
  const id = crypto.randomUUID()
  const proposal = call(IPC.proposeWeek, id, workspaceId, week, 'en')
  await vi.waitFor(() => expect(runClaude).toHaveBeenCalled())
  expect(runClaude.mock.lastCall![1]).toMatchObject({ workspaceId, model: 'claude-synthetic', mcpTools: [], timeoutMs: 300_000 })
  expect(runs.list(workspaceId).active[0]).toMatchObject({ id, kind: 'weekPlan', workspaceId, provider: 'claude', model: 'claude-synthetic' })
  expect(await call(IPC.proposeWeek, crypto.randomUUID(), workspaceId, week, 'en')).toEqual({ status: 'busy' })
  await call(IPC.cancelAgentTurn, id)
  expect(await proposal).toEqual({ status: 'cancelled' })
  expect(runTurn).not.toHaveBeenCalled()
  for (const change of [{ choice: { provider: 'openrouter', model: 'vendor/model', effort: 'high' } }, { choice: { provider: 'other', model: 'x' } }, { start: 'tomorrow' }, { brief: 'mine' }]) {
    await expect(call(IPC.proposeWeek, crypto.randomUUID(), workspaceId, { ...week, ...change }, 'en')).rejects.toThrow('Invalid request')
  }
})

it('keeps the two CLIs in separate slots and cancels only the named turn', async () => {
  runClaude.mockImplementation((_settings, _input, { signal }) =>
    new Promise((resolve) => signal.addEventListener('abort', () => resolve('cancelled'))))
  const id = crypto.randomUUID()
  const listed = call(IPC.listGenerationModels, id, workspaceId, 'claude', 'en')
  await vi.waitFor(() => expect(runClaude).toHaveBeenCalled())
  expect(await call(IPC.listGenerationModels, crypto.randomUUID(), workspaceId, 'codex', 'en')).toEqual({ status: 'model_unavailable' })
  expect(await call(IPC.listGenerationModels, crypto.randomUUID(), workspaceId, 'claude', 'en')).toEqual({ status: 'busy' })
  await call(IPC.cancelAgentTurn, id)
  expect(await listed).toEqual({ status: 'cancelled' })
})

it('refuses Claude models in a packaged build unless the owner opts in (ADR 0007)', async () => {
  app.isPackaged = true
  register()
  await call(IPC.saveAiDefaults, { sections: { research: { provider: 'claude', model: 'claude-synthetic', effort: null } } })
  expect(await call(IPC.listGenerationModels, crypto.randomUUID(), workspaceId, 'claude', 'en')).toEqual({ status: 'unavailable' })
  expect(await research()).toEqual({ status: 'unavailable' })
  expect(runClaude).not.toHaveBeenCalled()
  expect(runTurn).not.toHaveBeenCalled()
  vi.stubEnv('SOCIALITH_CLAUDE_TERMINAL', '1')
  register()
  vi.unstubAllEnvs()
  expect(await research()).toEqual({ status: 'rate_limited' })
})

it.each([
  ['a malformed model', { codex: { model: 'a b', effort: null } }],
  ['a provider the section does not support', { sections: { research: { provider: 'openrouter', model: 'vendor/model' } } }]
])('refuses to save %s', async (_name, patch) => {
  await expect(call(IPC.saveAiDefaults, patch)).rejects.toThrow('Invalid request')
  expect(await call(IPC.readAiDefaults)).toEqual(none)
})
