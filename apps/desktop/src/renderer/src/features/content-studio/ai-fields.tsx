import { RefreshCw, Sparkles } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input, controlClass } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { RunProgress } from '@/features/activity/run-progress'
import { RunSkills } from '@/features/activity/run-skills'
import { useCliStatus } from '@/features/agent/model-select'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { cliModels } from '../../../../shared/ai-defaults'
import type { ProviderId, RunCost } from '../../../../shared/ai-provider'
import {
  composeCaption, CONTENT_FIELDS, MAX_DESCRIPTION_LENGTH, MAX_POST_IMAGES, MAX_TITLE_LENGTH, TONES, unchangedFields,
  type ContentField, type GenerateFieldsResult, type Tone
} from '../../../../shared/content-fields'
import { MAX_CAPTION_LENGTH, type DraftFields } from '../../../../shared/studio'
import type { NicheBrief } from '../../../../shared/niche'
import type { PlanSlot } from '../../../../shared/plan'
import type { ResearchReference } from '../../../../shared/research'
import { PlainWriting } from './plain-writing'
import { ReportedCost, StudioModel, useStudioModel } from './studio-model'

/** The provider that ran: the picker can change afterwards. */
type Outcome = { status: GenerateFieldsResult['status'] | 'error'; provider: ProviderId }
type Values = Record<ContentField, string>

/**
 * YIN-64: the AI suggests a title, description and hashtags. Applying only fills the caption field;
 * saving a revision is still the write, and approval stays in the editorial review.
 */
export function AiFields({ workspaceId, fields, imageIds, idea, slot, disabled, onApply, onWork }: {
  workspaceId: string; fields: DraftFields
  /** The images of the post, without its videos. */
  imageIds: string[]
  idea: ResearchReference | undefined; slot: PlanSlot | undefined; disabled: boolean; onApply: (caption: string) => void
  /** True while a run is in progress or its suggestions are not applied: opening another draft would lose them. */
  onWork: (working: boolean) => void
}) {
  const { locale, m } = useI18n()
  const t = m.studio.ai
  const cliStatus = useCliStatus()
  const [nicheBrief, setNicheBrief] = useState<NicheBrief | null>()
  const model = useStudioModel(workspaceId, async () => setNicheBrief(await window.socialith.getNicheBrief(workspaceId)))
  const { choice, loaded } = model
  const [tone, setTone] = useState<Tone>('friendly')
  /** Off until the operator chooses it: the images leave this computer. */
  const [lookAtImages, setLookAtImages] = useState(false)
  const [values, setValues] = useState<Values>({ title: '', description: '', hashtags: '' })
  const [running, setRunning] = useState<ContentField[]>()
  /** The last run, also after its end. `turn` is set only while its answer is awaited. */
  const [runId, setRunId] = useState<string>()
  const [outcome, setOutcome] = useState<Outcome>()
  /** Apart from the outcome, which a completed run does not set. */
  const [costUsd, setCostUsd] = useState<RunCost['costUsd']>()
  /** Fields the last run returned with the same text as before. */
  const [unchanged, setUnchanged] = useState<ContentField[]>([])
  const [applied, setApplied] = useState('')
  const turn = useRef<string | undefined>(undefined)
  /** Kept pages of other workspaces show the same fields. */
  const fieldPrefix = useId()
  useEffect(() => () => {
    if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {})
    turn.current = undefined
  }, [])

  const brief = [fields.caption, fields.script].map((text) => text.trim()).filter(Boolean).join('\n\n')
  // A planned post without any text is here to get some. Opening the panel lists the models and runs none.
  const [startsOpen] = useState(Boolean(slot && !brief))
  // OpenRouter gets text only, whatever the model can do (ADR 0006), also while its list gives no choice yet.
  const openRouter = model.pick.provider === 'openrouter'
  const textOnly = openRouter ||
    Boolean(choice && choice.provider !== 'openrouter' && cliModels(model.sources, choice.provider)?.find(({ id }) => id === choice.model)?.textOnly)
  const images = lookAtImages && !textOnly ? imageIds.slice(0, MAX_POST_IMAGES) : []
  const hasTopic = Boolean(brief || idea || slot || images.length)
  async function generate(targets: ContentField[]) {
    if (turn.current || nicheBrief === undefined || !choice || !hasTopic) return
    const { provider } = choice
    const id = crypto.randomUUID()
    turn.current = id
    setRunId(id)
    setRunning(targets)
    setOutcome(undefined)
    setCostUsd(undefined)
    setUnchanged([])
    try {
      const result = await window.socialith.generateContentFields(id, workspaceId, {
        platform: fields.platform, format: fields.format, tone, choice, fields: targets, brief, ideaId: idea?.id ?? null, slotId: slot?.id ?? null, imageIds: images, current: values
      }, locale)
      if (turn.current !== id) return
      setCostUsd(result.costUsd)
      if (result.status !== 'completed') { setOutcome({ status: result.status, provider }); return }
      const { title, description, hashtags } = result.fields
      setUnchanged(unchangedFields(values, result.fields))
      setValues((previous) => ({
        title: title ?? previous.title, description: description ?? previous.description, hashtags: hashtags?.join(' ') ?? previous.hashtags
      }))
    } catch { if (turn.current === id) setOutcome({ status: 'error', provider }) }
    finally { if (turn.current === id) { turn.current = undefined; setRunning(undefined) } }
  }

  const caption = composeCaption(values)
  const fits = caption.length <= MAX_CAPTION_LENGTH
  const busy = running !== undefined
  const working = busy || (caption !== '' && caption !== applied)
  useEffect(() => {
    onWork(working)
    return () => onWork(false)
  }, [working, onWork])
  const canGenerate = !disabled && !busy && Boolean(nicheBrief !== undefined && choice && hasTopic)
  const textareaClass = cn(controlClass, 'h-auto min-h-24 resize-y px-3 py-2')

  return (
    <details className="group rounded-input border border-border p-3" open={startsOpen}
      onToggle={(event) => { if (event.currentTarget.open) void model.open() }}>
      <summary className="flex cursor-pointer items-center gap-2 pr-8 text-label"><Sparkles aria-hidden className="size-4" />{t.heading}</summary>
      <div className="mt-3 grid gap-4">
        <p className="text-caption text-text-secondary">{t.hint}</p>
        <StudioModel model={model} busy={busy} />
        {loaded && (
          // Same columns as the picker above, so the fields line up.
          <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))]">
            <label className="grid min-w-0 gap-1 text-label">{t.tone}
              <NativeSelect value={tone} disabled={busy} onChange={(event) => setTone(TONES.find((value) => value === event.target.value) ?? tone)}>
                {TONES.map((value) => <option key={value} value={value}>{t.tones[value]}</option>)}
              </NativeSelect>
            </label>
          </div>
        )}
        {loaded && (imageIds.length > 0 ? (
          <label className="flex items-center gap-2 text-label">
            <input type="checkbox" className="size-4 accent-primary" checked={lookAtImages && !textOnly} disabled={disabled || busy || textOnly} onChange={(event) => setLookAtImages(event.target.checked)} />
            {t.lookAtImages(Math.min(imageIds.length, MAX_POST_IMAGES))}
          </label>
        ) : !openRouter && <p className="text-caption text-text-secondary">{t.noImages}</p>)}
        {textOnly && imageIds.length > 0 && <p className="text-caption text-warning">{openRouter ? t.openRouterTextOnly : t.textOnly}</p>}
        {model.ready && nicheBrief !== undefined && <div className="grid gap-1">
          <p className="text-label">{t.context}</p>
          <ul className="list-disc space-y-1 break-words pl-5 text-caption text-text-secondary">
            <li>{t.contextDraft}</li>
            {images.length > 0 && <li>{t.contextImages(images.length, imageIds.length)}</li>}
            {slot && <li>{t.contextSlot([slot.angle, slot.pillar, slot.recurringFormat].filter(Boolean).join(' · '))}</li>}
            {idea && <li>{t.contextIdea(idea.title)}</li>}
            <li>{!nicheBrief ? t.briefMissing : nicheBrief.decision === 'no_go' ? t.briefNoGo : t.contextBrief(nicheBrief.niche)}</li>
          </ul>
        </div>}
        {loaded && <RunSkills stage="caption" busy={busy} />}
        {/* The text of the scenes panel does not suggest the images. */}
        {loaded && !hasTopic && <p className="text-caption text-warning">{openRouter ? m.studio.scenes.needsTopic : t.needsTopic}</p>}
        {loaded && (
          <Button className="justify-self-start" disabled={!canGenerate} loading={running && running.length > 1}
            onClick={() => void generate([...CONTENT_FIELDS])}>
            {running && running.length > 1 ? t.generating : t.generate}
          </Button>
        )}
        <RunProgress runId={runId} waiting={busy} />
        {outcome && outcome.status !== 'cancelled' && <p role="status" className="text-sm">{outcome.status === 'invalid_result' || outcome.status === 'image_too_large' ? t.outcomes[outcome.status] : cliStatus(outcome.status, outcome.provider)}</p>}
        <ReportedCost costUsd={costUsd} />
        {unchanged.length > 0 && <p role="status" className="text-sm">{t.unchanged(unchanged.map((field) => t.fields[field]).join(', '))}</p>}
        {loaded && CONTENT_FIELDS.map((field) => {
          const label = t.fields[field]
          const regenerating = running?.length === 1 && running[0] === field
          const props = {
            value: values[field], disabled: disabled || busy,
            onChange: (event: { target: { value: string } }) => setValues((previous) => ({ ...previous, [field]: event.target.value }))
          }
          return (
            <div key={field} className="grid gap-1">
              <label htmlFor={`${fieldPrefix}-${field}`} className="text-label">{label}</label>
              <div className="flex items-start gap-1">
                {field === 'description'
                  ? <textarea id={`${fieldPrefix}-${field}`} className={textareaClass} maxLength={MAX_DESCRIPTION_LENGTH} {...props} />
                  : <Input id={`${fieldPrefix}-${field}`} maxLength={field === 'title' ? MAX_TITLE_LENGTH : 400} {...props} />}
                <Button variant="icon" disabled={!canGenerate} aria-label={t.regenerate(label)} title={t.regenerate(label)}
                  loading={regenerating} onClick={() => void generate([field])}>
                  {!regenerating && <RefreshCw aria-hidden />}
                </Button>
              </div>
              {/* Checks what the AI wrote before it reaches the draft. Only the operator's click changes the field. */}
              {field !== 'hashtags' && !regenerating && <PlainWriting label={label} text={values[field]}
                max={field === 'title' ? MAX_TITLE_LENGTH : MAX_DESCRIPTION_LENGTH}
                onApply={disabled || busy ? undefined : (text) => setValues((previous) => ({ ...previous, [field]: text }))} />}
            </div>
          )
        })}
        {loaded && (
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <Button variant="secondary" disabled={disabled || busy || !caption || !fits} onClick={() => { onApply(caption); setApplied(caption) }}>{t.apply}</Button>
            <span className={cn('text-caption', fits ? 'text-text-muted' : 'text-warning')}>{fits ? t.applyHint : t.tooLong(MAX_CAPTION_LENGTH)}</span>
          </div>
        )}
      </div>
    </details>
  )
}
