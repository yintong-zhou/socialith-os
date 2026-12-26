import { z } from 'zod'
import { line, text } from '../../shared/niche'
import {
  MAX_GENERATED_SCRIPT_LENGTH, MAX_SPOKEN_LENGTH, generateScenesRequest, type GeneratedScenes, type GenerateScenesRequest, type GenerateScenesResult
} from '../../shared/scenes'
import {
  MAX_RENDER_BODY_LENGTH, MAX_RENDER_HEADLINE_LENGTH, MAX_RENDER_PANELS, MAX_RENDER_TOPIC_LENGTH, MIN_RENDER_PANELS
} from '../../shared/studio-render'
import { MAX_PROMPT_LENGTH } from '../agents/codex'
import type { createAgentSessions } from '../agents/sessions'
import { SKILL_RULES } from '../skills/rules'
import type { Store } from '../storage/store'
import { logProviderOutcome } from './app-log'
import { contextData, contextRules, fitDraft, readContext, type DraftContext } from './content-fields'

type Sessions = Pick<ReturnType<typeof createAgentSessions>, 'start'>

/**
 * What a panel must be whatever skills are on: the renderer shows a Reel scene for three seconds without sound, and prints its number.
 * The lengths are below the limits of the render form, because one text over them makes the whole answer unusable.
 */
const base = {
  reel: 'panels: the scenes, in order. Each one fills the screen for three seconds, with no voice and no sound, so it must be read at a glance: a headline of at most 6 words and 40 characters, and a body of at most 8 words and 60 characters.',
  carousel: 'panels: the slides, in order. Each one has a headline of at most 48 characters and a body of at most 25 words and 140 characters.'
}
/** With a voice a scene lasts as long as its spoken text. More words than these leave a still picture on screen for too long (ADR 0010). */
const voiced = {
  panels: 'panels: the scenes, in order. Each one fills the screen for about five seconds, while a voice says its spoken text. The text on screen must still be read at a glance: a headline of at most 6 words and 40 characters, and a body of at most 8 words and 60 characters.',
  spoken: 'spoken: what the voice says during that scene, 10 to 12 words and at most 90 characters, easy to say in one breath. It adds to the text on screen and does not read it out. One after the other, the spoken texts are one speech that makes sense without the pictures. No square brackets, stage directions or labels.'
}
const script = 'script: what the operator says on camera when they film this Reel instead, at most 900 characters. One spoken line per line of text, with no stage directions, timings or labels.'

export function scenesPrompt(request: GenerateScenesRequest, locale: 'en' | 'it', context: DraftContext = {}, skills: readonly string[] = []): string {
  const { format } = request
  const reel = format === 'reel'
  const reelRule = (rule: 'scenes' | 'script') => skills.includes('ig-reel') ? ' ' + SKILL_RULES['ig-reel'].rules[rule] : ''
  const slideRule = skills.includes('ig-carousel') ? ' ' + SKILL_RULES['ig-carousel'].rules.slides : ''
  const build = (brief: string, evidence: string, current = request.current) => [
    `Write the text ${reel ? 'on screen in one Instagram Reel' : 'of the slides of one Instagram carousel'}, from the draft below: a topic label and ${MIN_RENDER_PANELS} to ${MAX_RENDER_PANELS[format]} ${reel ? 'scenes' : 'slides'}${request.script ? ', and a script to read aloud' : request.voice ? ', each with what a voice says over it' : ''}.`,
    ...contextRules(context, { tone: false }),
    `topic: the subject in one to three words and at most 24 characters. It is printed small on every ${reel ? 'scene' : 'slide'}.`,
    (request.voice ? voiced.panels : base[format]) + ' The body adds to its headline and never repeats it.' + (reel ? reelRule('scenes') : slideRule),
    ...(request.voice ? [voiced.spoken] : []),
    (request.voice ? 'topic, headline, body and spoken' : 'topic, headline and body') + ' are plain text on one line: no hashtags, links, emoji or numbering, because the number is printed already. Never leave a placeholder to fill in.',
    ...(request.script ? [script + reelRule('script')] : []),
    ...(skills.includes('ig-human') ? SKILL_RULES['ig-human'].rules[locale] : []),
    'Write in ' + (locale === 'it' ? 'Italian.' : 'English.'),
    ...(current ? ['The operator wants to replace the current fields. Write a clearly different version, not a light edit: another angle or opening and new wording, on the same topic and facts.'] : []),
    ...contextData(context, brief, evidence),
    ...(current ? ['Current fields: ' + JSON.stringify(current)] : [])
  ].join('\n')
  const { brief, evidence } = fitDraft(request.brief, context.idea?.evidence ?? '', build)
  const prompt = build(brief, evidence)
  // Only control characters in the current text, escaped in JSON, can still leave it too long.
  return prompt.length <= MAX_PROMPT_LENGTH ? prompt : build(brief, evidence, null)
}

const oneLine = (max: number) => z.string().transform((value) => value.replace(/\s+/g, ' ')).pipe(line(max))

/** Parses the final answer. One unusable text or a wrong number of panels makes it all unusable: dropping a panel would drop the ending. */
export function readScenes(answer: string, { format, script, voice }: Pick<GenerateScenesRequest, 'format' | 'script' | 'voice'>): GeneratedScenes | null {
  if (!answer || answer.length > 100_000) return null
  let value: unknown
  try { value = JSON.parse(answer) } catch { return null }
  const panel = z.object({ headline: oneLine(MAX_RENDER_HEADLINE_LENGTH), body: oneLine(MAX_RENDER_BODY_LENGTH) })
  const parsed = z.object({
    topic: oneLine(MAX_RENDER_TOPIC_LENGTH),
    panels: z.array(voice ? panel.extend({ spoken: oneLine(MAX_SPOKEN_LENGTH) }) : panel)
      .min(MIN_RENDER_PANELS).max(MAX_RENDER_PANELS[format]),
    script: script ? text(MAX_GENERATED_SCRIPT_LENGTH) : z.unknown().optional().transform(() => null)
  }).safeParse(value)
  return parsed.success ? parsed.data : null
}

/** Returns suggestions only: the operator checks the text, then renders it. */
export async function generateScenes(
  store: Store, sessions: Sessions, turnId: string, workspaceId: string, input: GenerateScenesRequest, locale: 'en' | 'it', skills: readonly string[]
): Promise<GenerateScenesResult> {
  const request = generateScenesRequest.parse(input)
  const context = readContext(store, workspaceId, request)
  // The limits are in the prompt and checked afterwards, as for the other structured runs.
  const schema = z.strictObject({
    topic: z.string(), panels: z.array(z.strictObject({ headline: z.string(), body: z.string(), ...(request.voice && { spoken: z.string() }) })),
    ...(request.script && { script: z.string() })
  })
  let answer = ''
  const status = await sessions.start(turnId, { workspaceId, prompt: scenesPrompt(request, locale, context, skills), tools: [], locale }, () => {}, {
    structured: { outputSchema: z.toJSONSchema(schema), webSearch: false, onAnswer: (value) => { answer = value } },
    provider: request.provider,
    model: request.model,
    ...(request.effort && { effort: request.effort })
  })
  if (status !== 'completed') return { status }
  const scenes = readScenes(answer, request)
  if (scenes) return { status, scenes }
  logProviderOutcome(request.provider, 'invalid_result')
  return { status: 'invalid_result' }
}
