import type { VoiceAlignment, VoiceProblem } from '../../shared/voice'
import { sceneSeconds } from './pilot-templates'

// Voice-over of a Reel (ADR 0010). One recording covers the whole Reel, and each scene gets its own piece of it.

/** Seconds of the recording that belong to one scene. */
export type VoiceSegment = { start: number; end: number }
export type ReelVoice = { mp3: Uint8Array; segments: readonly VoiceSegment[] }

/** The longest script the prompts ask for. Over a detailed background, a Reel this long is what the time limit of the render allows. */
export const maxVoiceSeconds = 45
const maxVoiceBytes = 4 * 1024 * 1024
/** Silence kept after the last word, so the Reel does not end on it. */
const tailSeconds = .4

/** The text to send for a Reel, from the spoken text of each scene. `voiceSegments` expects the timings of exactly this text. */
export function voiceText(texts: readonly string[]): string {
  return texts.join(' ')
}

/**
 * Finds the piece of each scene. A piece ends where the next scene starts to speak, so the pause stays with the scene before it and no
 * word is cut. Null when the timings are not those of these texts: the caller says so and never guesses.
 */
export function voiceSegments(
  texts: readonly string[], { characters, character_start_times_seconds: starts, character_end_times_seconds: ends }: VoiceAlignment
): VoiceSegment[] | null {
  if (!texts.length || texts.some((text) => !text.trim())) return null
  if (characters.join('') !== voiceText(texts) || starts.length !== characters.length || ends.length !== characters.length) return null
  const startAt = new Map<number, number>()
  let offset = 0
  let last = 0
  for (const [index, character] of characters.entries()) {
    const start = starts[index]!
    const end = ends[index]!
    if (!Number.isFinite(end) || !(start >= last && end >= start)) return null
    startAt.set(offset, start)
    offset += character.length
    last = start
  }
  const cuts = [0]
  offset = 0
  for (const text of texts.slice(0, -1)) {
    offset += text.length + 1
    const cut = startAt.get(offset)
    if (cut === undefined || cut <= cuts.at(-1)!) return null
    cuts.push(cut)
  }
  cuts.push(ends.at(-1)! + tailSeconds)
  return cuts.slice(1).map((end, index) => ({ start: cuts[index]!, end }))
}

/** How long a scene stays on screen: as long as its piece of the voice, and long enough to be read. */
export function voicedSeconds({ start, end }: VoiceSegment): number {
  return Math.max(sceneSeconds, end - start)
}

/** Why these pieces cannot go into a Reel, or null when they can. */
export function voiceProblem(segments: readonly VoiceSegment[] | null): VoiceProblem | null {
  if (!segments) return 'untimed'
  return segments.reduce((sum, segment) => sum + voicedSeconds(segment), 0) <= maxVoiceSeconds ? null : 'tooLong'
}

/** The recording comes from the network: this is checked before it is stored, and again before FFmpeg decodes it (SECURITY T19). */
export function isMp3(bytes: Uint8Array): boolean {
  const id3 = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33
  // Sync bits and layer III, with any MPEG version.
  const frame = bytes[0] === 0xff && (bytes[1]! & 0xe6) === 0xe2
  return bytes.length <= maxVoiceBytes && (id3 || frame)
}

export function checkVoice({ mp3, segments }: ReelVoice, scenes: number): void {
  if (!isMp3(mp3)) throw new Error('The voice is not an MP3 file of a usable size')
  const ordered = segments.every(({ start, end }, index) => start >= (segments[index - 1]?.end ?? 0) && end > start)
  if (segments.length !== scenes || !ordered || voiceProblem(segments)) throw new Error('The voice does not match the scenes')
}

/** FFmpeg filter that cuts the recording into its scenes and fills each piece with silence up to the length of its scene. */
export function voiceFilter(segments: readonly VoiceSegment[], sceneLengths: readonly number[]): string {
  const pieces = segments.map(({ start, end }, index) =>
    `[1:a]atrim=start=${start.toFixed(6)}:end=${end.toFixed(6)},asetpts=PTS-STARTPTS,apad=whole_dur=${sceneLengths[index]!.toFixed(6)}[s${index}]`)
  return `${pieces.join(';')};${segments.map((_, index) => `[s${index}]`).join('')}concat=n=${segments.length}:v=0:a=1[voice]`
}
