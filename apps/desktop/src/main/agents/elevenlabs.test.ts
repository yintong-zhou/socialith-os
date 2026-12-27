// ADR 0010: the ElevenLabs client against synthetic responses. Nothing here reaches the network.
import { beforeEach, expect, it, vi } from 'vitest'
import { logProviderOutcome } from '../services/app-log'
import { createSpeech, listVoices } from './elevenlabs'

vi.mock('../services/app-log', () => ({ logProviderOutcome: vi.fn() }))

const key = 'synthetic-elevenlabs-key'
const mp3 = Uint8Array.from([0xff, 0xfb, 1, 2, 3, 4])
const audio_base64 = Buffer.from(mp3).toString('base64')
const alignment = { characters: ['a'], character_start_times_seconds: [0], character_end_times_seconds: [.1] }
const answer = (body: unknown, init?: ResponseInit) => vi.fn<typeof fetch>(async () => Response.json(body, init))
const speak = (fetchFn: typeof fetch, timeoutMs?: number) => createSpeech({ key, voiceId: 'Voice1', text: 'Uno. Due.', fetch: fetchFn, timeoutMs })

beforeEach(() => vi.clearAllMocks())

it('sends one request to the fixed host, with the text, the model and nothing else', async () => {
  const fetchFn = answer({ audio_base64, alignment }, { headers: { 'character-cost': '9' } })
  expect(await speak(fetchFn)).toEqual({ status: 'completed', mp3, alignment, characterCost: '9' })
  expect(fetchFn).toHaveBeenCalledOnce()
  const [url, init] = fetchFn.mock.calls[0]!
  expect(url).toBe('https://api.elevenlabs.io/v1/text-to-speech/Voice1/with-timestamps?output_format=mp3_44100_128')
  expect(init).toMatchObject({ method: 'POST', redirect: 'error', headers: { 'xi-api-key': key } })
  expect(JSON.parse(init!.body as string)).toEqual({ text: 'Uno. Due.', model_id: 'eleven_v4' })
})

it('keeps paid audio when the timings or the cost are missing or strange', async () => {
  for (const strange of [undefined, null, 'none', { characters: ['a'] }, { ...alignment, character_start_times_seconds: ['0'] }]) {
    expect(await speak(answer({ audio_base64, alignment: strange }))).toEqual({ status: 'completed', mp3, alignment: null, characterCost: null })
  }
})

it('refuses an answer without MP3 audio', async () => {
  for (const body of [{}, { audio_base64: '' }, { audio_base64: Buffer.from('<html>').toString('base64') }, []]) {
    expect(await speak(answer(body))).toEqual({ status: 'protocol_error' })
  }
})

it.each([
  [401, { detail: { code: 'invalid_api_key', message: key } }, 'authentication_required'],
  // What the real API answered to a made-up key on 2026-12-26.
  [401, { detail: { type: 'authentication_error', code: 'unauthorized', message: 'Invalid API key', status: 'invalid_api_key' } }, 'authentication_required'],
  [403, { detail: { type: 'authorization_error', code: 'subscription_required' } }, 'insufficient_credits'],
  [401, { detail: { status: 'quota_exceeded', message: key } }, 'insufficient_credits'],
  [401, { detail: { status: 'missing_permissions' } }, 'configuration_rejected'],
  [402, { detail: 'pay' }, 'insufficient_credits'],
  [403, null, 'configuration_rejected'],
  [404, { detail: { code: 'voice_not_found' } }, 'model_unavailable'],
  [422, { detail: [{ msg: key }] }, 'provider_error'],
  [429, {}, 'rate_limited'],
  [500, {}, 'provider_error']
])('reduces a %i to a status', async (status, body, expected) => {
  // Exactly the status: no message of the provider goes on.
  expect(await speak(answer(body, { status }))).toEqual({ status: expected })
  expect(vi.mocked(logProviderOutcome).mock.calls).toEqual([['elevenlabs', expected]])
})

it('never throws and never retries', async () => {
  const broken = vi.fn<typeof fetch>(async () => { throw new TypeError(key) })
  expect(await speak(broken)).toEqual({ status: 'provider_error' })
  const slow = vi.fn<typeof fetch>((_, init) => new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('aborted')))))
  expect(await speak(slow, 5)).toEqual({ status: 'timed_out' })
  expect([broken.mock.calls.length, slow.mock.calls.length]).toEqual([1, 1])
})

it('lists the voices of the account, cleaned and without rows it cannot use', async () => {
  const fetchFn = answer({ voices: [
    { voice_id: 'Voice1', name: 'Ada\u202e\n Synthetic', labels: { language: 'it', gender: 'female', accent: 7 }, verified_languages: [{ language: 'en' }, { language: 'it' }] },
    { voice_id: 'Voice2', name: 'Plain', labels: null },
    { voice_id: '../v1/user', name: 'Path' }, { voice_id: 'Voice3', name: ' ' }, 'text'
  ] })
  expect(await listVoices({ key, voiceId: 'Voice1', fetch: fetchFn })).toEqual({ status: 'completed', voices: [
    { id: 'Voice1', name: 'Ada Synthetic', details: 'it, en · female' }, { id: 'Voice2', name: 'Plain', details: '' }
  ] })
  const [url, init] = fetchFn.mock.calls[0]!
  expect(url).toMatch(/^https:\/\/api\.elevenlabs\.io\/v2\/voices\?.*voice_ids=Voice1$/)
  expect(init).toMatchObject({ method: 'GET', redirect: 'error', headers: { 'xi-api-key': key } })
  expect(await listVoices({ key, fetch: answer({ detail: {} }) })).toEqual({ status: 'protocol_error' })
  expect(await listVoices({ key, fetch: fetchFn, signal: AbortSignal.abort() })).toEqual({ status: 'cancelled' })
})
