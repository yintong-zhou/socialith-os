import { z } from 'zod'
import type { ProviderRunStatus } from './ai-provider'
import { MAX_SPOKEN_LENGTH } from './scenes'
import { MAX_RENDER_PANELS, MIN_RENDER_PANELS } from './studio-render'

// Reel voice-over with ElevenLabs (ADR 0010, YIN-81).

/** Who reads the text. `synthetic` is always true: a published Reel must be able to say so. */
export type SyntheticVoice = { synthetic: true; provider: 'elevenlabs'; model: string; voiceId: string; voiceName: string }

/** Timings of one recording, as ElevenLabs returns them in `alignment`. */
export type VoiceAlignment = {
  characters: string[]
  character_start_times_seconds: number[]
  character_end_times_seconds: number[]
}

/** What an audio asset keeps. The timings are the raw ones, so a better way to read them never costs a new recording. */
export type VoiceRecording = SyntheticVoice & { texts: string[]; alignment: VoiceAlignment | null; characterCost: string | null }
/** What a Reel with a voice keeps. */
export type ReelVoiceSource = SyntheticVoice & { sourceAssetId: string }

/** The spoken text of a scene as it is sent, stored and compared. */
export const spokenLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

export const createVoiceRequest = z.strictObject({
  /** Part of a URL. */
  voiceId: z.string().regex(/^[A-Za-z0-9]{1,64}$/),
  texts: z.array(z.string().max(MAX_SPOKEN_LENGTH).transform(spokenLine).pipe(z.string().min(1))).min(MIN_RENDER_PANELS).max(MAX_RENDER_PANELS.reel),
  /** Pay for a new recording also when the same voice has already read the same texts. */
  again: z.boolean()
})
export type CreateVoiceRequest = z.infer<typeof createVoiceRequest>

export type VoiceFailure = Exclude<ProviderRunStatus, 'completed'>
/** `details` holds the labels ElevenLabs gives, such as languages and gender. */
export type VoiceOption = { id: string; name: string; details: string }
export type ListVoicesResult =
  /** `lastVoiceId` is the voice this workspace used last, so an account keeps its own. */
  | { status: 'completed'; voices: VoiceOption[]; lastVoiceId: string | null }
  | { status: VoiceFailure }

/** Why a recording cannot go into a Reel. It is kept anyway, because it is paid for. */
export type VoiceProblem = 'untimed' | 'tooLong'
export type ReelRecording = {
  assetId: string
  voiceId: string
  voiceName: string
  texts: string[]
  /** `character-cost` as ElevenLabs reported it, never turned into money. */
  characterCost: string | null
  problem: VoiceProblem | null
  mp3: Uint8Array<ArrayBuffer>
}
export type CreateVoiceResult =
  /** `reused` means that nothing was sent: the workspace already had this recording. */
  | { status: 'completed'; reused: boolean; recording: ReelRecording }
  /** `maybeCharged` is set only when the paid request had left and nobody can tell from here whether it was charged. */
  | { status: VoiceFailure; maybeCharged?: boolean }
