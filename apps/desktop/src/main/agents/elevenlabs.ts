import { z } from 'zod'
import type { VoiceAlignment, VoiceOption } from '../../shared/voice'
import { isMp3 } from '../rendering/voice'
import { logProviderOutcome } from '../services/app-log'
import { plainText } from '../services/plain-text'
import { call, type Failure, type Fetch } from './api-call'

// ElevenLabs, called directly with the operator's own key (ADR 0010). One fixed host, no SDK and no retry.

const API = 'https://api.elevenlabs.io'
export const VOICE_MODEL = 'eleven_v4'
/** List price read on 2026-12-26. A plan pays with credits, so this is only good for an estimate. */
export const USD_PER_1000_CHARACTERS = .08

/** The code is current, the status is older. Only these two are read, and only to be compared. */
const errorBody = z.object({ detail: z.object({ code: z.string().optional().catch(undefined), status: z.string().optional().catch(undefined) }) })
// A voice or a feature that the plan does not include comes as a 403, like a missing permission.
const NO_CREDITS = ['insufficient_credits', 'quota_exceeded', 'subscription_required', 'feature_not_available']
const NO_PERMISSION = ['insufficient_permissions', 'missing_permissions']

async function statusFor(response: Response): Promise<Failure['status']> {
  const { code, status } = errorBody.safeParse(await response.json().catch(() => null)).data?.detail ?? {}
  const is = (codes: readonly string[]) => [code, status].some((value) => value !== undefined && codes.includes(value))
  // A 401 can also mean that the credits are over or that the key lacks a permission.
  if (response.status === 402 || is(NO_CREDITS)) return 'insufficient_credits'
  if (response.status === 403 || is(NO_PERMISSION)) return 'configuration_rejected'
  if (response.status === 401) return 'authentication_required'
  if (response.status === 404) return 'model_unavailable'
  if (response.status === 408) return 'timed_out'
  if (response.status === 429) return 'rate_limited'
  return 'provider_error'
}

const label = z.string().optional().catch(undefined)
const voiceRow = z.object({
  voice_id: z.string().regex(/^[A-Za-z0-9]{1,64}$/),
  name: z.string(),
  labels: z.object({ language: label, gender: label, accent: label }).nullish().catch(null),
  verified_languages: z.array(z.object({ language: label })).nullish().catch(null)
})

/** Voices already in the account. Free, and no text is sent. ponytail: the first 100 by name; follow `next_page_token` if someone has more. */
export async function listVoices({ key, voiceId, fetch: fetchFn = fetch, signal, timeoutMs = 30_000 }: {
  key: string; voiceId?: string; fetch?: Fetch; signal?: AbortSignal; timeoutMs?: number
}): Promise<{ status: 'completed'; voices: VoiceOption[] } | Failure> {
  const query = new URLSearchParams({ page_size: '100', sort: 'name', sort_direction: 'asc', include_total_count: 'false', ...(voiceId && { voice_ids: voiceId }) })
  // Never forward the key to another host.
  const init: RequestInit = { method: 'GET', headers: { 'xi-api-key': key }, redirect: 'error' }
  const result = await call(fetchFn, `${API}/v2/voices?${query}`, init, signal, timeoutMs, statusFor, async (response) => {
    const body = z.object({ voices: z.array(z.unknown()) }).safeParse(await response.json())
    if (!body.success) return { status: 'protocol_error' as const }
    const voices = body.data.voices.flatMap((item): VoiceOption[] => {
      const row = voiceRow.safeParse(item).data
      const name = plainText(row?.name, 80)
      if (!row || !name) return []
      const languages = [...new Set([row.labels?.language, ...(row.verified_languages ?? []).map(({ language }) => language)])].slice(0, 8)
      const details = [languages.filter(Boolean).join(', '), row.labels?.gender, row.labels?.accent].map((text) => plainText(text, 60)).filter(Boolean)
      return [{ id: row.voice_id, name, details: details.join(' · ') }]
    })
    return { status: 'completed' as const, voices }
  })
  logProviderOutcome('elevenlabs', result.status, 'provider_models_failed')
  return result
}

const times = z.array(z.number()).max(5000)
const speech = z.object({
  audio_base64: z.string().min(1),
  // Strange timings must not discard audio that is already paid for.
  alignment: z.object({
    characters: z.array(z.string()).max(5000), character_start_times_seconds: times, character_end_times_seconds: times
  }).nullish().catch(null)
})

export type Speech = { status: 'completed'; mp3: Uint8Array<ArrayBuffer>; alignment: VoiceAlignment | null; characterCost: string | null }

/**
 * One paid request, already confirmed by the operator. It takes no cancel signal: once sent it is charged, so its audio is worth waiting for.
 */
export async function createSpeech({ key, voiceId, text, fetch: fetchFn = fetch, timeoutMs = 120_000 }: {
  key: string; voiceId: string; text: string; fetch?: Fetch; timeoutMs?: number
}): Promise<Speech | Failure> {
  const init: RequestInit = {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    redirect: 'error',
    body: JSON.stringify({ text, model_id: VOICE_MODEL })
  }
  const url = `${API}/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`
  const result = await call(fetchFn, url, init, undefined, timeoutMs, statusFor, async (response): Promise<Speech | Failure> => {
    const body = speech.safeParse(await response.json()).data
    // A copy: a small Buffer shares its memory with others, and all of it would cross IPC.
    const mp3 = new Uint8Array(Buffer.from(body?.audio_base64 ?? '', 'base64'))
    if (!body || !isMp3(mp3)) return { status: 'protocol_error' }
    return {
      status: 'completed', mp3, alignment: body.alignment ?? null, characterCost: plainText(response.headers.get('character-cost') ?? undefined, 20) ?? null
    }
  })
  logProviderOutcome('elevenlabs', result.status)
  return result
}
