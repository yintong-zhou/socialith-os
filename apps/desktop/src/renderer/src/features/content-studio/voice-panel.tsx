import { AudioLines } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { RunProgress } from '@/features/activity/run-progress'
import { useI18n } from '@/i18n'
import type { ListVoicesResult, ReelRecording, VoiceFailure, VoiceProblem } from '../../../../shared/voice'

type VoicePanelProps = {
  workspaceId: string
  /** The spoken text of every scene, as `spokenLine` gives it. */
  texts: string[]
  disabled: boolean
  /** The last recording, also when the texts have changed since. */
  recording: ReelRecording | undefined
  onRecording: (recording: ReelRecording) => void
  /** True from the request to its answer: the texts must not change meanwhile. */
  onRunning: (running: boolean) => void
}

type Outcome =
  | { kind: 'created' | 'reused' } | { kind: 'unusable'; problem: VoiceProblem } | { kind: 'failed'; status: VoiceFailure | 'error'; maybeCharged?: boolean }

export const reads = (recording: ReelRecording, texts: readonly string[]): boolean => recording.texts.join('\n') === texts.join('\n')

/** Makes the voice of a Reel with ElevenLabs (YIN-81, ADR 0010). Main confirms and sends it, and keeps the audio. */
export function VoicePanel({ workspaceId, texts, disabled, recording, onRecording, onRunning }: VoicePanelProps) {
  const { locale, m } = useI18n()
  const t = m.studio.reelVoice
  const field = useId()
  const [list, setList] = useState<ListVoicesResult | { status: 'error' }>()
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState<string>()
  const [running, setRunning] = useState(false)
  const [runId, setRunId] = useState<string>()
  const [outcome, setOutcome] = useState<Outcome>()
  const mounted = useRef(true)
  const voices = list?.status === 'completed' ? list.voices : []
  const voiceId = picked ?? (list?.status === 'completed' && voices.some(({ id }) => id === list.lastVoiceId) ? list.lastVoiceId! : '')
  const complete = texts.every(Boolean)
  const again = Boolean(recording && recording.voiceId === voiceId && reads(recording, texts))
  const failure = (status: VoiceFailure | 'error') => (status !== 'error' && (t.outcomes[status] ?? m.strategy.ai.outcomes[status])) || m.agent.statuses.error

  useEffect(() => {
    let active = true
    void window.socialith.listVoices(workspaceId).catch(() => ({ status: 'error' as const })).then((result) => { if (active) setList(result) })
    return () => { active = false }
  }, [workspaceId, attempt])
  const load = (): void => { setList(undefined); setAttempt((count) => count + 1) }
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  // The operator may come back from Settings with a key.
  usePageShown(() => { if (list && list.status !== 'completed') load() })
  useEffect(() => {
    onRunning(running)
    return () => onRunning(false)
  }, [running, onRunning])

  async function create(): Promise<void> {
    if (running || !voiceId || !complete) return
    const id = crypto.randomUUID()
    setRunId(id)
    setRunning(true)
    setOutcome(undefined)
    const result = await window.socialith.createVoice(id, workspaceId, { voiceId, texts, again }, locale).catch(() => ({ status: 'error' as const }))
    if (!mounted.current) return
    setRunning(false)
    if (result.status !== 'completed') return setOutcome({ ...result, kind: 'failed' })
    // Nothing ran, so there is no progress to show.
    if (result.reused) setRunId(undefined)
    const { problem } = result.recording
    setOutcome(problem ? { kind: 'unusable', problem } : { kind: result.reused ? 'reused' : 'created' })
    onRecording(result.recording)
  }

  return (
    <section aria-labelledby={`${field}-heading`} className="grid gap-3 rounded-input border p-3">
      <h3 id={`${field}-heading`} className="flex items-center gap-2 text-label"><AudioLines aria-hidden className="size-4" />{t.heading}</h3>
      <p className="text-caption text-text-secondary">{t.hint}</p>
      {!list && <p role="status" className="text-caption">{t.loading}</p>}
      {list && list.status !== 'completed' && <p role="alert" className="text-sm text-danger">{failure(list.status)}</p>}
      {list?.status === 'completed' && voices.length === 0 && <p role="status" className="text-sm">{t.noVoices}</p>}
      {voices.length > 0 && (
        <div className="grid gap-1 text-label">
          <label htmlFor={`${field}-voice`}>{t.voice}</label>
          <NativeSelect id={`${field}-voice`} value={voiceId} disabled={disabled || running} onChange={(event) => setPicked(event.target.value)}>
            <option value="">{t.choose}</option>
            {voices.map(({ id, name, details }) => <option key={id} value={id}>{[name, details].filter(Boolean).join(' · ')}</option>)}
          </NativeSelect>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {voices.length > 0 && <Button type="button" variant="secondary" disabled={disabled || !voiceId || !complete} loading={running}
          onClick={() => void create()}>{running ? t.creating : again ? t.again : t.create}</Button>}
        {list && <Button type="button" variant="ghost" disabled={disabled || running} onClick={load}>{t.reload}</Button>}
      </div>
      {voices.length > 0 && !complete && <p className="text-caption text-text-muted">{t.needsTexts}</p>}
      <RunProgress runId={runId} />
      <div aria-live="polite" className="empty:absolute">
        {outcome?.kind === 'failed' ? <p role="alert" className="text-sm text-danger">{failure(outcome.status)}{outcome.maybeCharged && ` ${t.maybeCharged}`}</p>
          : outcome?.kind === 'unusable' ? <p role="alert" className="text-sm text-warning">{t.problems[outcome.problem]}</p>
            : outcome && <p role="status" className="text-sm text-success">{t[outcome.kind]}</p>}
      </div>
      {recording && <Recording key={recording.assetId} recording={recording} />}
    </section>
  )
}

function Recording({ recording: { mp3, voiceName, characterCost } }: { recording: ReelRecording }) {
  const { m: { studio: { reelVoice: t } } } = useI18n()
  const player = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([mp3], { type: 'audio/mpeg' }))
    if (player.current) player.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [mp3])
  return (
    <div className="grid gap-1">
      <audio ref={player} controls aria-label={t.player(voiceName)} className="w-full" />
      <p className="text-caption text-text-secondary">{t.player(voiceName)}. {characterCost ? t.cost(characterCost) : t.costUnavailable}</p>
    </div>
  )
}
