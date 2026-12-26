// ADR 0010: the pieces of a voice-over, from synthetic timings. The smoke test covers the sound itself.
import { expect, it } from 'vitest'
import { MAX_SPOKEN_LENGTH } from '../../shared/scenes'
import { MAX_RENDER_PANELS } from '../../shared/studio-render'
import type { VoiceAlignment } from '../../shared/voice'
import { checkVoice, maxVoiceSeconds, voicedSeconds, voiceFilter, voiceSegments, voiceText } from './voice'

/** Every character lasts a tenth of a second. */
function timings(text: string): VoiceAlignment {
  const characters = Array.from(text)
  return {
    characters,
    character_start_times_seconds: characters.map((_, index) => index / 10),
    character_end_times_seconds: characters.map((_, index) => (index + 1) / 10)
  }
}
const texts = ['Uno due.', 'Tre 🎒 è.', 'Quattro']
const mp3 = (...head: number[]) => Uint8Array.from([...head, ...new Uint8Array(16)])
const frame = mp3(0xff, 0xfb)

it('cuts where the next scene starts to speak, and keeps a little silence at the end', () => {
  const segments = voiceSegments(texts, timings(voiceText(texts)))!
  // Characters are counted as the provider does, one for an emoji, while text offsets count two.
  expect(segments.map(({ start }) => start)).toEqual([0, .9, 1.8])
  expect(segments.map(({ end }) => end)).toEqual([.9, 1.8, expect.closeTo(2.9)])
})

it('does not guess when the timings are not those of the texts', () => {
  const good = timings(voiceText(texts))
  const change = (field: 'character_start_times_seconds' | 'character_end_times_seconds', index: number, value: number) =>
    ({ ...good, [field]: good[field].map((time, at) => at === index ? value : time) })
  const bad: [readonly string[], VoiceAlignment][] = [
    [texts, timings('Uno due. Tre zaini. Quattro')], [texts.slice(0, 2), good], [[], timings('')], [['Uno', ' ', 'due'], timings('Uno   due')],
    [texts, { ...good, character_start_times_seconds: good.character_start_times_seconds.slice(1) }],
    [texts, { ...good, character_end_times_seconds: [] }],
    [texts, change('character_start_times_seconds', 5, 0)], [texts, change('character_start_times_seconds', 5, Number.NaN)],
    [texts, change('character_end_times_seconds', 5, 0)], [texts, change('character_end_times_seconds', 24, Number.POSITIVE_INFINITY)],
    // A scene that takes no time at all.
    [['a', 'b'], { ...timings('a b'), character_start_times_seconds: [0, 0, 0] }]
  ]
  for (const [sent, alignment] of bad) expect(voiceSegments(sent, alignment)).toBeNull()
})

it('keeps a scene on screen as long as its voice, and never less than three seconds', () => {
  expect([{ start: 0, end: 2 }, { start: 2, end: 6.5 }].map(voicedSeconds)).toEqual([3, 4.5])
  expect(voiceFilter([{ start: 0, end: 2 }, { start: 2, end: 6.5 }], [3, 4.5])).toBe(
    '[1:a]atrim=start=0.000000:end=2.000000,asetpts=PTS-STARTPTS,apad=whole_dur=3.000000[s0];' +
    '[1:a]atrim=start=2.000000:end=6.500000,asetpts=PTS-STARTPTS,apad=whole_dur=4.500000[s1];[s0][s1]concat=n=2:v=0:a=1[voice]')
})

it('refuses a recording that is not a small MP3, or does not match the scenes', () => {
  const segments = [{ start: 0, end: 2 }, { start: 2, end: 5 }]
  expect(() => checkVoice({ mp3: frame, segments }, 2)).not.toThrow()
  expect(() => checkVoice({ mp3: mp3(0x49, 0x44, 0x33), segments }, 2)).not.toThrow()
  // A playlist, a WAV, AAC frames, an empty file and one over the limit.
  const large = new Uint8Array(4 * 1024 * 1024 + 1)
  large.set(frame)
  for (const bytes of [Buffer.from('#EXTM3U\nfile.ts'), Buffer.from('RIFF....WAVE'), mp3(0xff, 0xf1), new Uint8Array(), large]) {
    expect(() => checkVoice({ mp3: bytes, segments }, 2)).toThrow('not an MP3')
  }
  const wrong = [
    [{ start: 0, end: 2 }], [{ start: 0, end: 2 }, { start: 1, end: 5 }], [{ start: 0, end: 0 }, { start: 2, end: 5 }],
    [{ start: 0, end: 2 }, { start: 2, end: Number.NaN }], [{ start: -1, end: 2 }, { start: 2, end: 5 }],
    // Too long only because a short scene is held for three seconds.
    [{ start: 0, end: 1 }, { start: 1, end: maxVoiceSeconds - 1 }]
  ]
  for (const pieces of wrong) expect(() => checkVoice({ mp3: frame, segments: pieces }, 2)).toThrow('does not match')
})

it('lets the longest spoken texts fit, at the reading speed measured for ADR 0010', () => {
  const charactersPerSecond = 503 / 40.8
  expect(MAX_RENDER_PANELS.reel * (MAX_SPOKEN_LENGTH + 1) / charactersPerSecond).toBeLessThan(maxVoiceSeconds)
})
