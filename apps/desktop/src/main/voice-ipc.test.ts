// ADR 0010: the paid voice request from the page to the saved recording. The provider is mocked: nothing is sent or charged.
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'
import type { CreateVoiceResult, VoiceAlignment } from '../shared/voice'

const confirmInApp = vi.fn()
vi.mock('electron', () => ({ app: {}, dialog: {} }))
vi.mock('./confirm', () => ({ confirmInApp: (...args: unknown[]) => confirmInApp(...args) }))
const { registerVoice } = await import('./voice-ipc')
const { voiceText } = await import('./rendering/voice')
const { assetPath, getAsset, listAssets } = await import('./storage/assets')
const { openStore } = await import('./storage/store')
const { createDraft, ensureWorkspace } = await import('./services/drafts')
const reelVoice = await import('./services/reel-voice')
const { loadReelVoice } = reelVoice
const { createRunTracker } = await import('./services/run-tracker')
const { readStudioLibrary } = await import('./services/studio')
const { readStudioPreview } = await import('./services/studio-media')

const origin = 'app://renderer'
const key = 'synthetic-elevenlabs-key'
const texts = ['Uno due.', 'Tre quattro.']
const request = { voiceId: 'Voice1', texts, again: false }
const timings = (text: string, step = .1): VoiceAlignment => {
  const characters = Array.from(text)
  return { characters, character_start_times_seconds: characters.map((_, i) => i * step), character_end_times_seconds: characters.map((_, i) => (i + 1) * step) }
}

let folder: string
let store: ReturnType<typeof openStore>
let workspace: string
let stored: string | null
let runs: ReturnType<typeof createRunTracker>
let sender: EventEmitter & { isDestroyed: () => boolean }
/** Paid requests only. Each one gets different audio, as a real one would. */
let posts: { url: string; body: { text: string } }[]
let speech: (text: string) => Promise<Response>
const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>()
const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({ senderFrame: { url: origin + '/index.html', parent: null }, sender }, ...args)
const create = (change: Partial<typeof request> = {}, id: string = crypto.randomUUID(), into = workspace) =>
  invoke(IPC.createVoice, id, into, { ...request, ...change }, 'it') as Promise<CreateVoiceResult>
const audio = (alignment: unknown, headers?: Record<string, string>) =>
  Response.json({ audio_base64: Buffer.from([0xff, 0xfb, posts.length, 1]).toString('base64'), alignment }, { headers })
const done = (result: CreateVoiceResult) => {
  if (result.status !== 'completed') throw new Error(result.status)
  return result
}

beforeEach(() => {
  vi.clearAllMocks()
  folder = mkdtempSync(join(tmpdir(), 'socialith-voice-'))
  store = openStore(folder, join(import.meta.dirname, '../../drizzle'))
  workspace = ensureWorkspace(store, 'Synthetic workspace').id
  stored = key
  posts = []
  sender = Object.assign(new EventEmitter(), { isDestroyed: () => false })
  confirmInApp.mockResolvedValue(true)
  speech = async (text) => audio(timings(text), { 'character-cost': '21' })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === 'GET') return Response.json({ voices: [{ voice_id: 'Voice1', name: 'Ada', labels: { language: 'it' } }] })
    const body = JSON.parse(init.body as string) as { text: string }
    posts.push({ url, body })
    return speech(body.text)
  }))
  runs = createRunTracker({ store, publish: () => {} })
  const secrets = {
    isConfigured: async () => stored !== null, isEncryptionAvailable: () => true, read: async () => stored,
    save: async (value: string) => { stored = value; return 'saved' as const }, clear: async () => { stored = null }
  }
  registerVoice({ handle: (channel: string, fn: never) => handlers.set(channel, fn) } as never, [origin], store, () => ({}) as never, secrets, runs)
})
afterEach(() => {
  vi.unstubAllGlobals()
  store.close()
  rmSync(folder, { recursive: true, force: true })
})

it('never returns the key', async () => {
  expect(await invoke(IPC.setElevenLabsKey, key)).toEqual({ saved: 'saved', configured: true, encryptionAvailable: true })
  const answers = [await invoke(IPC.inspectElevenLabs), await invoke(IPC.listVoices, workspace), await create(), await invoke(IPC.clearElevenLabsKey)]
  expect(JSON.stringify(answers)).not.toContain(key)
  expect(await invoke(IPC.listVoices, workspace)).toEqual({ status: 'not_configured' })
  expect(await create({ again: true })).toEqual({ status: 'not_configured' })
})

it('shows what leaves the computer, whose voice it is and what it may cost, and sends nothing when declined', async () => {
  confirmInApp.mockResolvedValue(false)
  const id = crypto.randomUUID()
  expect(await create({ texts: ['  Uno\n due. ', 'Tre quattro.'] }, id)).toEqual({ status: 'declined' })
  const { message, detail } = confirmInApp.mock.calls[0]![1] as { message: string; detail: string }
  expect(message).toContain('Synthetic workspace')
  // 21 characters at 0.08 USD per 1,000.
  for (const part of ['Voce: Ada · it', 'Caratteri: 21', '0,0017', 'Uno due. Tre quattro.', 'piano ElevenLabs a pagamento']) expect(detail).toContain(part)
  expect(posts).toEqual([])
  expect(runs.list(workspace).recent).toEqual([])
})

it('refuses a voice that is not in the account, and invalid requests, before asking', async () => {
  expect(await create({ voiceId: 'Voice2' })).toEqual({ status: 'model_unavailable' })
  for (const change of [{ voiceId: '../user' }, { texts: ['One scene'] }, { texts: ['Uno.', '  '] }, { texts: ['Uno.', 'x'.repeat(121)] }]) {
    await expect(create(change)).rejects.toThrow('Invalid request')
  }
  expect(confirmInApp).not.toHaveBeenCalled()
  expect(posts).toEqual([])
})

it('saves the recording, and pays for the same texts and voice only when asked again', async () => {
  const id = crypto.randomUUID()
  const first = done(await create({}, id))
  expect(first).toMatchObject({ reused: false, recording: { voiceName: 'Ada', texts, characterCost: '21', problem: null } })
  expect(posts.map(({ body }) => body.text)).toEqual([voiceText(texts)])
  expect(runs.list(workspace).recent[0]).toMatchObject({ id, kind: 'voice', provider: null, outcome: 'completed' })

  const second = done(await create())
  expect(second).toEqual({ ...first, reused: true })
  expect(confirmInApp).toHaveBeenCalledOnce()
  expect(posts).toHaveLength(1)
  expect(await invoke(IPC.listVoices, workspace)).toMatchObject({ status: 'completed', lastVoiceId: 'Voice1' })

  const third = done(await create({ again: true }))
  expect(third.recording.assetId).not.toBe(first.recording.assetId)
  expect(posts).toHaveLength(2)
  // Other texts, another workspace and a damaged file are not the same recording.
  await create({ texts: [...texts].reverse() })
  const other = ensureWorkspace(store, 'Other workspace').id
  await create({}, undefined, other)
  expect(posts).toHaveLength(4)
  expect(await invoke(IPC.listVoices, ensureWorkspace(store, 'Empty workspace').id)).toMatchObject({ lastVoiceId: null })
  const latest = getAsset(store, workspace, third.recording.assetId)!
  writeFileSync(assetPath(store, workspace, latest.sha256), 'damaged')
  expect(done(await create()).recording.assetId).toBe(first.recording.assetId)
})

it('keeps a recording it cannot time, and says so', async () => {
  for (const [alignment, problem] of [[null, 'untimed'], [timings('Altro testo'), 'untimed'], [timings(voiceText(texts), 3), 'tooLong']] as const) {
    speech = async () => audio(alignment)
    const { recording } = done(await create({ again: true }))
    expect(recording).toMatchObject({ problem, characterCost: null })
    await expect(loadReelVoice(store, workspace, recording.assetId, 2)).rejects.toMatchObject({ code: 'renderVoiceInvalid' })
  }
})

it('goes back to the good recording after a new take that no Reel can use', async () => {
  const good = done(await create()).recording
  speech = async () => audio(null)
  expect(done(await create({ again: true })).recording.problem).toBe('untimed')
  expect(done(await create())).toEqual({ status: 'completed', reused: true, recording: good })
  expect(posts).toHaveLength(2)
})

it('speaks of a possible charge only after the request was sent', async () => {
  // Refused by the provider, so not made. Then an answer nobody can read.
  speech = async () => Response.json({}, { status: 429 })
  expect(await create()).toEqual({ status: 'rate_limited', maybeCharged: false })
  speech = async () => Response.json({})
  expect(await create()).toEqual({ status: 'protocol_error', maybeCharged: true })
  speech = async (text) => audio(timings(text))
  vi.spyOn(reelVoice, 'saveRecording').mockRejectedValueOnce(Object.assign(new Error('Synthetic full disk'), { code: 'ENOSPC' }))
  expect(await create()).toEqual({ status: 'failed', maybeCharged: true })
  // The same kind of failure while the free list loads.
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({}, { status: 500 })))
  expect(await create()).toEqual({ status: 'provider_error' })
  expect(posts).toHaveLength(3)
})

it('saves the audio also when the operator cancels or leaves after the request was sent', async () => {
  for (const stop of [(id: string) => runs.cancel(id), () => sender.emit('render-process-gone')]) {
    const id = crypto.randomUUID()
    speech = async (text) => { stop(id); return audio(timings(text)) }
    expect(await create({ again: true }, id)).toMatchObject({ status: 'completed' })
    expect(runs.list(workspace).recent[0]).toMatchObject({ outcome: 'completed' })
  }
  expect(posts).toHaveLength(2)
})

it('sends nothing when the operator cancels, leaves or removes the key while the confirmation is open', async () => {
  const id = crypto.randomUUID()
  for (const [stop, status] of [
    [() => runs.cancel(id), 'cancelled'], [() => sender.emit('render-process-gone'), 'cancelled'], [() => { stored = null }, 'not_configured']
  ] as const) {
    confirmInApp.mockImplementationOnce(async () => { stop(); return true })
    expect(await create({}, id)).toEqual({ status })
  }
  expect(posts).toEqual([])
})

it('runs one request at a time', async () => {
  let answer: (value: boolean) => void = () => {}
  confirmInApp.mockReturnValueOnce(new Promise<boolean>((resolve) => { answer = resolve }))
  const first = create()
  await vi.waitFor(() => expect(confirmInApp).toHaveBeenCalled())
  expect(await create()).toEqual({ status: 'busy' })
  answer(true)
  expect(await first).toMatchObject({ status: 'completed' })
  expect(posts).toHaveLength(1)
})

it('counts a refusal of the provider as a failed run, because the request was sent', async () => {
  speech = async () => Response.json({ detail: { code: 'invalid_api_key' } }, { status: 401 })
  expect(await create()).toEqual({ status: 'authentication_required', maybeCharged: false })
  expect(runs.list(workspace).recent[0]).toMatchObject({ kind: 'voice', outcome: 'failed' })
  expect(posts).toHaveLength(1)
})

it('keeps recordings out of the library, the drafts and the preview, and inside their workspace', async () => {
  const { assetId } = done(await create()).recording
  expect(listAssets(store, workspace)).toEqual([])
  expect(readStudioLibrary(store, workspace).assets).toEqual([])
  expect(() => createDraft(store, workspace, { platform: 'instagram', format: 'reel', caption: '', script: '', assetIds: [assetId] })).toThrow('Asset not found')
  await expect(readStudioPreview(store, workspace, assetId)).rejects.toMatchObject({ code: 'unsupportedMedia' })
  const { audio: voice, source } = await loadReelVoice(store, workspace, assetId, 2)
  expect(voice.segments).toHaveLength(2)
  expect(source).toEqual({ synthetic: true, provider: 'elevenlabs', model: 'eleven_v4', voiceId: 'Voice1', voiceName: 'Ada', sourceAssetId: assetId })
  await expect(loadReelVoice(store, workspace, assetId, 3)).rejects.toMatchObject({ code: 'renderVoiceInvalid' })
  await expect(loadReelVoice(store, ensureWorkspace(store, 'Other workspace').id, assetId, 2)).rejects.toMatchObject({ code: 'assetMissing' })
})
