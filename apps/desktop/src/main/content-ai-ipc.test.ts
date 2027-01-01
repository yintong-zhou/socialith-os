// YIN-60: the Content Studio generations behind the paid gate. The dialog, OpenRouter and both CLIs are mocked; the tracker, the sessions and the store are real.
import { EventEmitter } from 'node:events'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProviderChoice } from '../shared/ai-provider'
import type { GenerateImageResult } from '../shared/image-generation'
import { IPC } from '../shared/ipc'
import type { StructuredRunner } from './agents/structured-runner'
import type { OpenRouterRunOptions } from './agents/openrouter'
import type { TurnInput } from './agents/sessions'

const confirmInApp = vi.fn()
const listOpenRouterModels = vi.fn()
const openRouterRunner = vi.fn<(options: Pick<OpenRouterRunOptions, 'signal' | 'onStep' | 'model'>) => StructuredRunner>()
const runCodex = vi.fn()
const runClaude = vi.fn()
const readPostImages = vi.fn()
vi.mock('electron', () => ({ app: { isPackaged: false, on: () => {} }, dialog: {} }))
vi.mock('./confirm', () => ({ confirmInApp: (...args: unknown[]) => confirmInApp(...args) }))
vi.mock('./agents/openrouter', () => ({
  MAX_OUTPUT_TOKENS: 8192,
  listOpenRouterModels: () => listOpenRouterModels(),
  openRouterRunner: (options: OpenRouterRunOptions) => openRouterRunner(options)
}))
vi.mock('./agents/claude-turn', () => ({ runClaudeTurn: (...args: unknown[]) => runClaude(...args) }))
vi.mock('./agents/codex', async (original) => ({
  ...await original<typeof import('./agents/codex')>(), runWorkspaceCodexTurn: (...args: unknown[]) => runCodex(...args)
}))
vi.mock('./services/post-images', () => ({ readPostImages: (...args: unknown[]) => readPostImages(...args) }))
const { registerAgent } = await import('./agent-ipc')
const { registerContentAi } = await import('./content-ai-ipc')
const { ensureWorkspace } = await import('./services/drafts')
const { saveNicheBrief, setNicheDecision } = await import('./services/niche-validation')
const { savePlanSlot } = await import('./services/plan-slots')
const { createRunTracker } = await import('./services/run-tracker')
const { importStudioAsset, StudioFailure } = await import('./services/studio-media')
const { MAX_IMAGE_BYTES } = await import('./agents/codex-protocol')
const { listAssets } = await import('./storage/assets')
const { openStore } = await import('./storage/store')

const origin = 'app://renderer'
const event = {
  senderFrame: { url: origin + '/index.html', parent: null }, sender: Object.assign(new EventEmitter(), { isDestroyed: () => false, send: () => {} })
}
const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>()
const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!(event, ...args)

const router: ProviderChoice = { provider: 'openrouter', model: 'vendor/model' }
const codex: ProviderChoice = { provider: 'codex', model: 'gpt-synthetic' }
const claude: ProviderChoice = { provider: 'claude', model: 'claude-synthetic' }
const listed = { status: 'completed', models: [{ id: 'vendor/model', name: 'Model', promptPrice: '0.000001', completionPrice: '0.000002', contextLength: 1000 }] }

const context = { brief: 'Synthetic post', ideaId: null, slotId: null }
const panel = { headline: 'One lens', body: 'Nine days.' }
const scenes = { topic: 'Kit', panels: [panel, panel] }
const slot = { local: '2027-01-19T09:30', pillar: 'Light', recurringFormat: 'Quick lesson', postType: 'image', angle: 'Arrive before dawn', idea: '' }
const planned = { planned: { local: '2027-01-20T18:00', timeZone: 'Europe/Rome' }, pillar: 'Gear', recurringFormat: 'Field notes', postType: 'reel', ideaId: null } as const
const fields = {
  channel: IPC.generateContentFields, kind: 'contentFields', subjects: ['the post text', 'il testo del post'], skills: ['ig-caption', 'ig-human'],
  request: { ...context, platform: 'instagram', format: 'image', tone: 'friendly', fields: ['title'], imageIds: [], current: { title: '', description: '', hashtags: '' } },
  answer: { title: 'A hook' }, result: { fields: { title: 'A hook' } }
}
const reel = {
  channel: IPC.generateScenes, kind: 'scenes', subjects: ['the Reel scenes', 'le scene del Reel'], skills: ['ig-reel', 'ig-human'],
  request: { ...context, format: 'reel', script: false, voice: false, current: null }, answer: scenes, result: { scenes: { ...scenes, script: null } }
}
const carousel = {
  ...reel, subjects: ['the carousel slides', 'le slide del carosello'], skills: ['ig-carousel', 'ig-human'], request: { ...reel.request, format: 'carousel' }
}
const plan = {
  channel: IPC.proposeWeek, kind: 'weekPlan', subjects: ['the editorial plan', 'il piano editoriale'], skills: ['ig-plan'],
  request: { start: '2027-01-18', period: 'week', timeZone: 'Europe/Rome' }, answer: { slots: [slot] },
  result: { slots: [expect.objectContaining({ angle: 'Arrive before dawn', ideaId: null })], skipped: 0 }
}
type Case = { channel: string; request: object }
const cases = [['post text', fields], ['Reel scenes', reel], ['carousel slides', carousel], ['plan', plan]] as const

let folder: string
let store: ReturnType<typeof openStore>
let runs: ReturnType<typeof createRunTracker>
let workspaceId: string
let configured: boolean
let answer: string
/** What reached OpenRouter. */
let sent: { prompt: string; schema: Record<string, unknown> }[]
let costUsd: string | null

const generate = ({ channel, request }: Case, choice: ProviderChoice, { change = {}, id = crypto.randomUUID() as string, workspace = workspaceId, locale = 'en' } = {}) =>
  call(channel, id, workspace, { ...request, choice, ...change }, locale)
const nothingSent = () => expect([sent.length, ...[openRouterRunner, runCodex, runClaude].map((mock) => mock.mock.calls.length)]).toEqual([0, 0, 0, 0])

beforeEach(() => {
  // "Now" is the week before the proposed one.
  vi.useFakeTimers({ now: Date.parse('2027-01-13T10:00:00Z'), toFake: ['Date'] })
  vi.resetAllMocks()
  folder = mkdtempSync(join(tmpdir(), 'socialith-content-ai-'))
  writeFileSync(join(folder, 'agent-settings.json'), JSON.stringify({ executable: join(folder, 'codex.exe') }))
  writeFileSync(join(folder, 'claude-settings.json'), JSON.stringify({ executable: join(folder, 'claude.exe') }))
  store = openStore(folder, join(import.meta.dirname, '../../drizzle'))
  workspaceId = ensureWorkspace(store, 'Acme').id
  saveNicheBrief(store, workspaceId, {
    niche: 'Harbours', audience: 'Hobbyists', positioning: 'Practical', voice: 'Calm', pillars: ['Light', 'Gear', 'Places'],
    formats: ['Quick lesson', 'Field notes', 'Before and after'].map((name) => ({ name, description: 'Synthetic', cadence: 'weekly' }))
  })
  runs = createRunTracker({ store, publish: () => {} })
  configured = true
  sent = []
  costUsd = '0.0012'
  confirmInApp.mockResolvedValue(true)
  listOpenRouterModels.mockResolvedValue(listed)
  openRouterRunner.mockImplementation(({ onStep }) => async (prompt, schema) => {
    onStep?.('thinking')
    sent.push({ prompt, schema })
    return { status: 'completed', answer, costUsd }
  })
  runCodex.mockImplementation(async (_store, _settings, _input, { structured }) => { structured.onAnswer(answer); return 'completed' })
  runClaude.mockImplementation(async (_settings, _input, { structured }) => { structured.onAnswer(answer); return 'completed' })
  const ipc = { handle: (channel: string, fn: never) => handlers.set(channel, fn) } as never
  const secrets = { isConfigured: async () => configured, read: async () => 'synthetic-key' } as never
  const sessions = registerAgent(ipc, [origin], store, () => null, folder, runs)
  registerContentAi(ipc, [origin], store, () => ({}) as never, sessions, secrets, runs)
})
afterEach(() => { store.close(); rmSync(folder, { recursive: true, force: true }); vi.useRealTimers() })

describe.each(cases)('%s', (_name, test) => {
  it.each<[string, string, () => void]>([
    ['the operator declines', 'declined', () => { confirmInApp.mockResolvedValue(false) }],
    ['the model is not listed', 'model_unavailable', () => { listOpenRouterModels.mockResolvedValue({ status: 'completed', models: [] }) }],
    ['the price list is unavailable', 'configuration_rejected', () => { listOpenRouterModels.mockResolvedValue({ status: 'provider_error' }) }],
    ['no key is saved', 'not_configured', () => { configured = false }]
  ])('sends nothing, tries no CLI and has no cost when %s', async (_reason, status, arrange) => {
    arrange()
    // Strict: a cost that is undefined would still say a paid request was made.
    expect(await generate(test, router)).toStrictEqual({ status })
    nothingSent()
    expect(confirmInApp).toHaveBeenCalledTimes(status === 'declined' ? 1 : 0)
    expect(runs.list(workspaceId).recent).toEqual([])
  })

  it('returns the checked answer and its cost, and records the model and the skills the prompt followed', async () => {
    answer = JSON.stringify(test.answer)
    const id = crypto.randomUUID()
    expect(await generate(test, router, { id })).toStrictEqual({ status: 'completed', ...test.result, costUsd: '0.0012' })
    expect(sent).toHaveLength(1)
    expect([runCodex, runClaude].every((mock) => mock.mock.calls.length === 0)).toBe(true)
    expect(runs.list(workspaceId).recent[0]).toMatchObject({ id, kind: test.kind, provider: 'openrouter', model: 'vendor/model', skills: test.skills, outcome: 'completed' })
    // A missing cost stays missing: it is not zero and not "no request".
    costUsd = null
    expect(await generate(test, router)).toStrictEqual({ status: 'completed', ...test.result, costUsd: null })
  })

  it('keeps the cost of an unusable answer and of a failed request, and records both as failed', async () => {
    answer = 'not json'
    expect(await generate(test, router)).toStrictEqual({ status: 'invalid_result', costUsd: '0.0012' })
    openRouterRunner.mockReturnValue(async () => ({ status: 'provider_error', answer: '', costUsd: null }))
    expect(await generate(test, router)).toStrictEqual({ status: 'provider_error', costUsd: null })
    expect(runs.list(workspaceId).recent.map(({ outcome }) => outcome)).toEqual(['failed', 'failed'])
  })

  it('names the work and the workspace in the paid dialog, in both languages', async () => {
    answer = JSON.stringify(test.answer)
    await generate(test, router)
    await generate(test, router, { locale: 'it' })
    expect(confirmInApp.mock.calls.map(([, { message }]) => message)).toEqual([
      `Send up to 1 request to OpenRouter for ${test.subjects[0]} in Acme? Your OpenRouter account is charged.`,
      `Inviare fino a 1 richiesta a OpenRouter per ${test.subjects[1]} in Acme? Il costo è addebitato sul tuo account OpenRouter.`
    ])
  })

  it('aborts a paid request in flight when the renderer cancels the turn', async () => {
    openRouterRunner.mockImplementation(({ signal }) => () =>
      new Promise((resolve) => signal!.addEventListener('abort', () => resolve({ status: 'cancelled', answer: '', costUsd: null }))))
    const id = crypto.randomUUID()
    const result = generate(test, router, { id })
    await vi.waitFor(() => expect(openRouterRunner).toHaveBeenCalled())
    await call(IPC.cancelAgentTurn, id)
    // Already sent, so it may still be billed.
    expect(await result).toStrictEqual({ status: 'cancelled', costUsd: null })
    expect(runs.list(workspaceId).recent[0]).toMatchObject({ id, outcome: 'cancelled' })
  })

  it('sends nothing when the turn is cancelled as soon as it was asked, or during the dialog', async () => {
    const early = crypto.randomUUID()
    const first = generate(test, router, { id: early })
    await call(IPC.cancelAgentTurn, early)
    expect(await first).toStrictEqual({ status: 'cancelled' })
    const late = crypto.randomUUID()
    confirmInApp.mockImplementation(async () => { await call(IPC.cancelAgentTurn, late); return true })
    expect(await generate(test, router, { id: late })).toStrictEqual({ status: 'cancelled' })
    nothingSent()
  })

  it.each([codex, claude])('runs $provider without a dialog, OpenRouter or a cost', async (choice) => {
    answer = JSON.stringify(test.answer)
    expect(await generate(test, choice)).toStrictEqual({ status: 'completed', ...test.result })
    answer = 'not json'
    const id = crypto.randomUUID()
    expect(await generate(test, choice, { id })).toStrictEqual({ status: 'invalid_result' })
    expect(runs.list(workspaceId).recent.find((run) => run.id === id))
      .toMatchObject({ kind: test.kind, provider: choice.provider, model: choice.model, skills: test.skills, outcome: 'failed' })
    expect([choice.provider === 'codex' ? runCodex : runClaude, choice.provider === 'codex' ? runClaude : runCodex].map((mock) => mock.mock.calls.length)).toEqual([2, 0])
    for (const mock of [confirmInApp, listOpenRouterModels, openRouterRunner]) expect(mock).not.toHaveBeenCalled()
  })

  it('refuses an unknown workspace before any dialog', async () => {
    await expect(generate(test, router, { workspace: crypto.randomUUID() })).rejects.toThrow('Request failed')
    expect(confirmInApp).not.toHaveBeenCalled()
    nothingSent()
  })
})

describe('what cannot run asks for no consent', () => {
  afterEach(() => {
    expect(confirmInApp).not.toHaveBeenCalled()
    expect(listOpenRouterModels).not.toHaveBeenCalled()
    nothingSent()
    expect(runs.list(workspaceId)).toEqual({ active: [], recent: [] })
  })

  it('a plan without a usable brief, with too many slots or for a period that is over', async () => {
    expect(await generate(plan, router, { workspace: ensureWorkspace(store, 'No brief').id })).toStrictEqual({ status: 'no_brief' })
    await expect(generate(plan, router, { change: { start: '2027-01-04' } })).rejects.toThrow('Request failed')
    for (let index = 0; index < 100; index++) savePlanSlot(store, workspaceId, null, { ...planned, angle: 'x'.repeat(200) })
    expect(await generate(plan, router)).toStrictEqual({ status: 'too_long' })
    setNicheDecision(store, workspaceId, 'no_go', '')
    expect(await generate(plan, router)).toStrictEqual({ status: 'no_go' })
  })

  it.each([['post text', fields], ['scenes', reel]] as const)('%s about a missing idea or slot', async (_name, test) => {
    for (const change of [{ ideaId: crypto.randomUUID() }, { slotId: crypto.randomUUID() }]) await expect(generate(test, router, { change })).rejects.toThrow('Request failed')
  })

  it('images on OpenRouter, which would not see them', async () => {
    await expect(generate(fields, router, { change: { imageIds: [crypto.randomUUID()] } })).rejects.toThrow('Invalid request')
    expect(readPostImages).not.toHaveBeenCalled()
  })
})

describe('images of a post', () => {
  const imageIds = [crypto.randomUUID()]
  const images = [{ mime: 'image/jpeg', base64: 'synthetic' }]

  it('reach the Codex session, read once the turn holds its slot', async () => {
    answer = JSON.stringify(fields.answer)
    let release: () => void = () => {}
    runCodex.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve('failed') }))
    readPostImages.mockResolvedValue(images)
    const busy = generate(fields, codex)
    await vi.waitFor(() => expect(runCodex).toHaveBeenCalled())
    expect(await generate(fields, codex, { change: { imageIds } })).toEqual({ status: 'busy' })
    expect(readPostImages).not.toHaveBeenCalled()
    release()
    await busy
    expect(await generate(fields, codex, { change: { imageIds } })).toEqual({ status: 'completed', ...fields.result })
    expect(readPostImages).toHaveBeenCalledExactlyOnceWith(store, workspaceId, imageIds)
    expect(runCodex.mock.lastCall?.[2] as TurnInput).toMatchObject({ images })
  })

  it('that are too large are a refusal, and any other failure is not', async () => {
    readPostImages.mockRejectedValueOnce(new StudioFailure('previewTooLarge')).mockRejectedValueOnce(new StudioFailure('assetMissing'))
    expect(await generate(fields, codex, { change: { imageIds } })).toStrictEqual({ status: 'image_too_large' })
    expect(runs.list(workspaceId).recent).toEqual([])
    await expect(generate(fields, codex, { change: { imageIds } })).rejects.toThrow('Request failed')
    expect(runs.list(workspaceId).recent[0]?.outcome).toBe('failed')
    expect(runCodex).not.toHaveBeenCalled()
  })
})

describe('an image made with AI', () => {
  // A complete PNG of one pixel.
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII='
  const sized = (width: number) => { const bytes = Buffer.from(png, 'base64'); bytes.writeUInt32BE(width, 16); return bytes.toString('base64') }
  const request = { model: 'gpt-synthetic', effort: 'low', prompt: 'A lighthouse at dawn', format: 'image', sourceId: null as string | null }
  const create = (change = {}, { id = crypto.randomUUID() as string, workspace = workspaceId } = {}) =>
    call(IPC.generateImage, id, workspace, { ...request, ...change }, 'en') as Promise<GenerateImageResult>
  const returns = (...images: string[]) => runCodex.mockImplementation(async (_store, _settings, _input, { image }) => { images.forEach(image.onImage); return 'completed' })
  const stored = () => listAssets(store, workspaceId)
  const input = () => runCodex.mock.lastCall![2] as TurnInput

  it('goes to the library with how it was made, and a changed copy leaves the original alone', async () => {
    returns('not an image', png)
    const id = crypto.randomUUID()
    const first = await create({}, { id })
    expect(first).toEqual({ status: 'completed', asset: {
      id: expect.any(String), mime: 'image/png', size: Buffer.from(png, 'base64').length, origin: 'generated',
      originalName: expect.stringMatching(/^ai-image-[\d-]+\.png$/), aiImage: { prompt: request.prompt, onlyAi: true }
    } })
    expect(input()).toMatchObject({ workspaceId, model: 'gpt-synthetic', effort: 'low', mcpTools: [], timeoutMs: 300_000 })
    expect(input().images).toBeUndefined()
    expect(input().prompt).toContain('"A lighthouse at dawn"')
    expect(runs.list(workspaceId).recent[0]).toMatchObject({ id, kind: 'image', provider: 'codex', model: 'gpt-synthetic', outcome: 'completed' })
    nothingPaid()

    const [original] = stored()
    readPostImages.mockResolvedValue([{ mime: 'image/jpeg', base64: 'AAAA' }])
    returns(sized(2))
    const second = await create({ prompt: 'Make the sky pink', sourceId: original!.id })
    expect(readPostImages).toHaveBeenCalledWith(store, workspaceId, [original!.id])
    expect(input().images).toEqual([{ mime: 'image/jpeg', base64: 'AAAA' }])
    expect(second).toMatchObject({ status: 'completed', asset: { aiImage: { prompt: 'Make the sky pink', onlyAi: true } } })
    expect(stored()).toHaveLength(2)
    expect(stored()[0]).toEqual(original)
    expect(stored()[1]!.aiImage).toEqual({
      provider: 'codex', model: 'gpt-synthetic', prompt: 'Make the sky pink', source: { assetId: original!.id, sha256: original!.sha256 }, onlyAi: true
    })
  })

  it('remembers that an imported image is behind it, also after a second change', async () => {
    const path = join(folder, 'photo.png')
    writeFileSync(path, Buffer.from(sized(9), 'base64'))
    const { id } = await importStudioAsset(store, workspaceId, path)
    readPostImages.mockResolvedValue([{ mime: 'image/jpeg', base64: 'AAAA' }])
    returns(sized(3))
    const first = await create({ sourceId: id })
    returns(sized(4))
    expect(await create({ sourceId: first.status === 'completed' && first.asset.id })).toMatchObject({ asset: { aiImage: { onlyAi: false } } })
  })

  it.each([
    ['no image, whatever the model says', ''], ['something that is not an image', Buffer.from('<svg>'.repeat(20)).toString('base64')],
    ['a cut file', Buffer.from(png, 'base64').subarray(0, 60).toString('base64')], ['too many pixels', sized(24_000_001)],
    ['a video', Buffer.concat([Buffer.from([0, 0, 0, 16]), Buffer.from('ftypisom'), Buffer.alloc(12)]).toString('base64')],
    ['too many bytes', Buffer.concat([Buffer.from(png, 'base64').subarray(0, 33), Buffer.alloc(MAX_IMAGE_BYTES), Buffer.from(png, 'base64').subarray(-12)]).toString('base64')]
  ])('saves nothing for %s', async (_name, image) => {
    returns(...(image ? [image] : []))
    expect(await create()).toEqual({ status: 'invalid_result' })
    expect(stored()).toEqual([])
    expect(readdirSync(folder, { recursive: true }).filter((path) => String(path).includes('image-'))).toEqual([])
    expect(runs.list(workspaceId).recent[0]).toMatchObject({ kind: 'image', outcome: 'failed' })
  })

  it('refuses a source of another workspace, a source that is no image, a provider and an empty description, before any turn', async () => {
    returns(png)
    const other = ensureWorkspace(store, 'Other').id
    const foreign = await create({}, { workspace: other })
    runCodex.mockClear()
    await expect(create({ sourceId: foreign.status === 'completed' && foreign.asset.id })).rejects.toThrow()
    const path = join(folder, 'clip.mp4')
    writeFileSync(path, Buffer.concat([Buffer.from([0, 0, 0, 16]), Buffer.from('ftypisom'), Buffer.alloc(12)]))
    await expect(create({ sourceId: (await importStudioAsset(store, workspaceId, path)).id })).rejects.toThrow()
    for (const change of [{ provider: 'openrouter' }, { prompt: '  ' }, { model: '' }]) await expect(create(change)).rejects.toThrow()
    await expect(create({}, { workspace: crypto.randomUUID() })).rejects.toThrow()
    expect(runCodex).not.toHaveBeenCalled()
    expect(readPostImages).not.toHaveBeenCalled()
  })

  it('stops when the operator cancels, and saves nothing', async () => {
    runCodex.mockImplementation((_store, _settings, _input, { signal, image }) => new Promise((resolve) => signal.addEventListener('abort', () => {
      image.onImage(png)
      resolve('completed')
    })))
    const id = crypto.randomUUID()
    const result = create({}, { id })
    await vi.waitFor(() => expect(runCodex).toHaveBeenCalled())
    await call(IPC.cancelAgentTurn, id)
    expect(await result).toEqual({ status: 'cancelled' })
    expect(stored()).toEqual([])
    expect(runs.list(workspaceId).recent[0]).toMatchObject({ kind: 'image', outcome: 'cancelled' })
  })

  it('passes on the usage limit and a source that is too large', async () => {
    runCodex.mockResolvedValue('rate_limited')
    expect(await create()).toEqual({ status: 'rate_limited' })
    returns(png)
    const made = await create()
    readPostImages.mockRejectedValue(new StudioFailure('previewTooLarge'))
    expect(await create({ sourceId: made.status === 'completed' && made.asset.id })).toEqual({ status: 'image_too_large' })
  })

  const nothingPaid = () => expect([confirmInApp, openRouterRunner, runClaude].map((mock) => mock.mock.calls.length)).toEqual([0, 0, 0])
})

it('asks OpenRouter only for schemas its strict mode accepts: every object closed, every property required', async () => {
  const objects: unknown[] = []
  const strict = (node: unknown): void => {
    if (!node || typeof node !== 'object') return
    const object = node as { type?: string; properties?: object; required?: string[]; additionalProperties?: unknown }
    if (object.type === 'object') {
      objects.push(object)
      expect(object.additionalProperties).toBe(false)
      expect([...object.required ?? []].sort()).toEqual(Object.keys(object.properties ?? {}).sort())
    }
    Object.values(object).forEach(strict)
  }
  answer = 'not json'
  const requests: [Case, object][] = [
    [fields, {}], [fields, { fields: ['title', 'description', 'hashtags'] }], [reel, {}], [reel, { script: true }], [reel, { voice: true }], [carousel, {}], [plan, {}]
  ]
  for (const [test, change] of requests) await generate(test, router, { change })
  sent.forEach(({ schema }) => strict(schema))
  // One object for the post text, two for the panels and the slots.
  expect([sent.length, objects.length]).toEqual([7, 12])
})
