import type { BrowserWindow, WebContents } from 'electron'
import { z } from 'zod'
import { IPC } from '../shared/ipc'
import { createVoiceRequest, type CreateVoiceRequest, type CreateVoiceResult, type ListVoicesResult } from '../shared/voice'
import { onPageLost } from './agent-ipc'
import { createSpeech, listVoices, USD_PER_1000_CHARACTERS, VOICE_MODEL } from './agents/elevenlabs'
import type { SecretStore } from './agents/secret-store'
import { confirmInApp } from './confirm'
import { createHandler, unexpectedFailure, type IpcHandlers } from './ipc'
import { registerApiKey } from './key-ipc'
import { voiceText } from './rendering/voice'
import { getWorkspace } from './services/drafts'
import { findRecording, lastVoiceId, saveRecording } from './services/reel-voice'
import { statusOutcome, type RunTracker } from './services/run-tracker'
import type { Store } from './storage/store'

type Locale = 'en' | 'it'

/** Failures of a request that left, after which ElevenLabs may have made the audio. The others are refusals. */
const UNCLEAR: readonly CreateVoiceResult['status'][] = ['timed_out', 'protocol_error', 'provider_error']

const consent = {
  en: {
    title: 'Paid ElevenLabs request',
    message: (workspace: string) => `Send this text to ElevenLabs and create the voice for ${workspace}? Your ElevenLabs account is charged.`,
    detail: (voice: string, count: string, cost: string, price: string, text: string) => [
      `Voice: ${voice}`, `Characters: ${count}, in one request`,
      `Estimate: about ${cost} at list price (${price} per 1,000 characters). A plan pays with its credits, and some voices cost more.`,
      'Commercial use needs a paid ElevenLabs plan. The app cannot check yours.',
      'Once sent, the request cannot be stopped. The app never repeats it by itself.',
      '', 'Text that leaves this computer:', text
    ],
    allow: 'Send',
    cancel: 'Cancel'
  },
  it: {
    title: 'Richiesta a pagamento ElevenLabs',
    message: (workspace: string) => `Inviare questo testo a ElevenLabs e creare la voce per ${workspace}? Il costo è addebitato sul tuo account ElevenLabs.`,
    detail: (voice: string, count: string, cost: string, price: string, text: string) => [
      `Voce: ${voice}`, `Caratteri: ${count}, in una sola richiesta`,
      `Stima: circa ${cost} a prezzo di listino (${price} ogni 1.000 caratteri). Un piano paga con i suoi crediti, e alcune voci costano di più.`,
      'Per l’uso commerciale serve un piano ElevenLabs a pagamento. L’app non può controllare il tuo.',
      'Una volta inviata, la richiesta non si può fermare. L’app non la ripete mai da sola.',
      '', 'Testo che esce da questo computer:', text
    ],
    allow: 'Invia',
    cancel: 'Annulla'
  }
}

/** ElevenLabs key and Reel voice (YIN-81, ADR 0010). Every paid request is confirmed first, in a window owned by main. */
export function registerVoice(
  ipc: IpcHandlers, origins: readonly string[], store: Store, window: () => BrowserWindow | null, secrets: SecretStore,
  runs: Pick<RunTracker, 'track' | 'cancel'>
): void {
  const id = z.uuid()
  registerApiKey(ipc, origins, secrets, { inspect: IPC.inspectElevenLabs, set: IPC.setElevenLabsKey, clear: IPC.clearElevenLabsKey })

  async function voices(workspaceId: string): Promise<ListVoicesResult> {
    getWorkspace(store, workspaceId)
    const key = await secrets.read()
    if (!key) return { status: 'not_configured' }
    const listed = await listVoices({ key })
    return listed.status === 'completed' ? { ...listed, lastVoiceId: lastVoiceId(store, workspaceId) } : listed
  }

  function confirmed(owner: BrowserWindow, workspaceId: string, voice: string, text: string, locale: Locale): Promise<boolean> {
    const labels = consent[locale]
    const usd = (value: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', currencyDisplay: 'code', maximumSignificantDigits: 2 }).format(value)
    const count = Array.from(text).length
    return confirmInApp(owner, {
      title: labels.title, message: labels.message(getWorkspace(store, workspaceId).name),
      detail: labels.detail(voice, count.toLocaleString(locale), usd(count / 1000 * USD_PER_1000_CHARACTERS), usd(USD_PER_1000_CHARACTERS), text).join('\n'),
      cancel: labels.cancel, confirm: labels.allow, locale
    })
  }

  // The tracker refuses only a repeated id: without this, two requests could wait for a confirmation each.
  let busy = false
  async function create(
    sender: WebContents, runId: string, workspaceId: string, { voiceId, texts, again }: CreateVoiceRequest, locale: Locale
  ): Promise<CreateVoiceResult> {
    getWorkspace(store, workspaceId)
    if (busy) return { status: 'busy' }
    busy = true
    try {
      const saved = again ? undefined : await findRecording(store, workspaceId, { model: VOICE_MODEL, voiceId, texts })
      if (saved) return { status: 'completed', reused: true, recording: saved }
      const meta = { id: runId, kind: 'voice', workspaceId, provider: null, model: null } as const
      return await runs.track<CreateVoiceResult>(meta, async (report, signal) => {
        // Both stop the run only until the request leaves: after that its audio is paid for, so it is saved.
        const unwatch = onPageLost(sender, () => runs.cancel(runId))
        try {
          const listKey = await secrets.read()
          if (!listKey) return { status: 'not_configured' }
          // The name on the confirmation comes from ElevenLabs, never from the page.
          const listed = await listVoices({ key: listKey, voiceId, signal })
          if (listed.status !== 'completed') return listed
          const voice = listed.voices.find((one) => one.id === voiceId)
          if (!voice) return { status: 'model_unavailable' }
          const owner = window()
          if (!owner) return { status: 'declined' }
          const text = voiceText(texts)
          report('confirming')
          const allowed = await confirmed(owner, workspaceId, [voice.name, voice.details].filter(Boolean).join(' · '), text, locale)
          if (signal.aborted) return { status: 'cancelled' }
          if (!allowed) return { status: 'declined' }
          // Decrypted again right before the request (ADR 0006): removing the key while the window is open stops it.
          const key = await secrets.read()
          if (!key) return { status: 'not_configured' }
          if (signal.aborted) return { status: 'cancelled' }
          report('speaking')
          const speech = await createSpeech({ key, voiceId, text })
          if (speech.status !== 'completed') return { ...speech, maybeCharged: UNCLEAR.includes(speech.status) }
          report('saving')
          const { mp3, alignment, characterCost } = speech
          try {
            return {
              status: 'completed', reused: false,
              recording: await saveRecording(store, workspaceId, {
                synthetic: true, provider: 'elevenlabs', model: VOICE_MODEL, voiceId, voiceName: voice.name, texts, alignment, characterCost
              }, mp3)
            }
          } catch (error) {
            return unexpectedFailure<CreateVoiceResult>({ status: 'failed', maybeCharged: true }, error)
          }
        } finally {
          unwatch()
        }
      }, { outcome: ({ status }) => statusOutcome(status) })
    } finally {
      busy = false
    }
  }

  ipc.handle(IPC.listVoices, createHandler(origins, z.tuple([id]), voices))
  ipc.handle(IPC.createVoice, (event, ...input) => createHandler(origins, z.tuple([id, id, createVoiceRequest, z.enum(['en', 'it'])]),
    (runId, workspaceId, request, locale) => create(event.sender, runId, workspaceId, request, locale))(event, ...input))
}
