import { Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { RunProgress } from '@/features/activity/run-progress'
import { RunSkills } from '@/features/activity/run-skills'
import { useCliStatus } from '@/features/agent/model-select'
import { useI18n } from '@/i18n'
import type { ProviderId, RunCost } from '../../../../shared/ai-provider'
import type { NicheBrief } from '../../../../shared/niche'
import type { PlanSlot } from '../../../../shared/plan'
import type { ResearchReference } from '../../../../shared/research'
import type { GeneratedScenes, GenerateScenesRequest, GenerateScenesResult, SceneFormat } from '../../../../shared/scenes'
import type { DraftFields } from '../../../../shared/studio'
import { ReportedCost, StudioModel, useStudioModel } from './studio-model'

/** What the panel knows about the draft it writes for. */
export type SceneDraft = { workspaceId: string; fields: DraftFields; idea: ResearchReference | undefined; slot: PlanSlot | undefined }

/**
 * YIN-81: the AI writes the text of the scenes or slides into the render form, which the operator checks before
 * rendering. For a Reel without a script it also suggests one, which reaches the draft only with a click.
 */
export function AiScenes({ draft: { workspaceId, fields, idea, slot }, format, voice, current, disabled, onRunning, onFill, onScript, onWork }: {
  draft: SceneDraft; format: SceneFormat
  /** Also write what a voice says over each scene, instead of a separate script. */
  voice: boolean
  /** The text now in the form, or null when it is empty. */
  current: GenerateScenesRequest['current']
  disabled: boolean
  onRunning: (running: boolean) => void
  onFill: (scenes: GeneratedScenes) => void
  onScript: (script: string) => void
  /** True while a run is in progress or its script is not used yet: opening another draft would lose them. */
  onWork: (working: boolean) => void
}) {
  const { locale, m } = useI18n()
  const t = m.studio.scenes
  const context = m.studio.ai
  const cliStatus = useCliStatus()
  const [nicheBrief, setNicheBrief] = useState<NicheBrief | null>()
  const model = useStudioModel(workspaceId, async () => setNicheBrief(await window.socialith.getNicheBrief(workspaceId)))
  const { choice, loaded } = model
  const [running, setRunning] = useState(false)
  /** The last run, also after its end. `turn` is set only while its answer is awaited. */
  const [runId, setRunId] = useState<string>()
  /** The provider that ran: the picker can change afterwards. */
  const [outcome, setOutcome] = useState<{ status: GenerateScenesResult['status'] | 'error'; provider: ProviderId }>()
  const [costUsd, setCostUsd] = useState<RunCost['costUsd']>()
  const [script, setScript] = useState<string | null>(null)
  const turn = useRef<string | undefined>(undefined)
  useEffect(() => () => {
    if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {})
    turn.current = undefined
  }, [])
  useEffect(() => {
    onRunning(running)
    return () => onRunning(false)
  }, [running, onRunning])
  const working = running || script !== null
  useEffect(() => {
    onWork(working)
    return () => onWork(false)
  }, [working, onWork])

  const brief = [fields.caption, fields.script].map((text) => text.trim()).filter(Boolean).join('\n\n')
  const hasTopic = Boolean(brief || idea || slot)
  const writesScript = format === 'reel' && !voice && !fields.script.trim()
  const canGenerate = !disabled && !running && nicheBrief !== undefined && Boolean(choice && hasTopic)

  async function generate(): Promise<void> {
    if (turn.current || !canGenerate || !choice) return
    const { provider } = choice
    const id = crypto.randomUUID()
    turn.current = id
    setRunId(id)
    setRunning(true)
    setOutcome(undefined)
    setCostUsd(undefined)
    try {
      const result = await window.socialith.generateScenes(id, workspaceId, {
        format, choice, brief, ideaId: idea?.id ?? null, slotId: slot?.id ?? null, script: writesScript, voice, current
      }, locale)
      if (turn.current !== id) return
      setCostUsd(result.costUsd)
      setOutcome({ status: result.status, provider })
      if (result.status !== 'completed') return
      setScript(result.scenes.script)
      onFill(result.scenes)
    } catch { if (turn.current === id) setOutcome({ status: 'error', provider }) }
    finally { if (turn.current === id) { turn.current = undefined; setRunning(false) } }
  }

  return (
    <details className="group rounded-input border border-border p-3" onToggle={(event) => { if (event.currentTarget.open) void model.open() }}>
      <summary className="flex cursor-pointer items-center gap-2 text-label"><Sparkles aria-hidden className="size-4" />{t.heading[format]}</summary>
      <div className="mt-3 grid gap-4">
        <p className="text-caption text-text-secondary">{t.hint[format]}</p>
        <StudioModel model={model} busy={running} />
        {model.ready && nicheBrief !== undefined && <div className="grid gap-1">
          <p className="text-label">{context.context}</p>
          <ul className="list-disc space-y-1 break-words pl-5 text-caption text-text-secondary">
            <li>{t.contextDraft}</li>
            {slot && <li>{context.contextSlot([slot.angle, slot.pillar, slot.recurringFormat].filter(Boolean).join(' · '))}</li>}
            {idea && <li>{context.contextIdea(idea.title)}</li>}
            <li>{!nicheBrief ? context.briefMissing : nicheBrief.decision === 'no_go' ? context.briefNoGo : context.contextBrief(nicheBrief.niche)}</li>
          </ul>
        </div>}
        {loaded && <RunSkills stage={format} busy={running} />}
        {loaded && (writesScript || voice) && <p className="text-caption text-text-secondary">{voice ? t.writesSpoken : t.writesScript}</p>}
        {loaded && !hasTopic && <p className="text-caption text-warning">{t.needsTopic}</p>}
        {loaded && (
          <Button className="justify-self-start" disabled={!canGenerate} loading={running} onClick={() => void generate()}>
            {running ? t.generating : current ? t.replace[format] : t.generate[format]}
          </Button>
        )}
        <RunProgress runId={runId} waiting={running} />
        {outcome && outcome.status !== 'cancelled' && <p role="status" className="text-sm">
          {outcome.status === 'completed' ? t.filled[format] : outcome.status === 'invalid_result' ? t.invalid : cliStatus(outcome.status, outcome.provider)}
        </p>}
        <ReportedCost costUsd={costUsd} />
        {script !== null && (
          <section aria-label={t.script} className="grid gap-2 rounded-input border border-border p-3">
            <span className="text-label">{t.script}</span>
            <p className="max-h-64 overflow-y-auto overscroll-contain whitespace-pre-wrap break-words text-sm">{script}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" disabled={disabled || running} onClick={() => { onScript(script); setScript(null) }}>
                {fields.script.trim() ? t.replaceScript : t.useScript}
              </Button>
              <Button variant="ghost" disabled={running} onClick={() => setScript(null)}>{t.dropScript}</Button>
            </div>
            <p className="text-caption text-text-muted">{t.scriptHint}</p>
          </section>
        )}
      </div>
    </details>
  )
}
