import { RefreshCw, Sparkles } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input, controlClass } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { ChoiceProblem, EffortSelect, ModelOptions, problemProps } from '@/features/agent/model-select'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { codexProblem, sectionChoice } from '../../../../shared/ai-defaults'
import {
  composeCaption, CONTENT_FIELDS, MAX_DESCRIPTION_LENGTH, MAX_TITLE_LENGTH, TONES,
  type CodexModel, type ContentField, type GenerateFieldsResult, type ModelListResult, type Tone
} from '../../../../shared/content-fields'
import { MAX_CAPTION_LENGTH, type DraftFields } from '../../../../shared/studio'

type Status = ModelListResult['status'] | GenerateFieldsResult['status'] | 'error'
type Values = Record<ContentField, string>

/**
 * YIN-64: Codex suggests a title, description and hashtags. Applying only fills the caption field;
 * saving a revision is still the write, and approval stays in the editorial review.
 */
export function AiFields({ workspaceId, fields, disabled, onApply }: {
  workspaceId: string; fields: DraftFields; disabled: boolean; onApply: (caption: string) => void
}) {
  const { locale, m } = useI18n()
  const t = m.studio.ai
  const [models, setModels] = useState<CodexModel[]>()
  const [modelId, setModelId] = useState('')
  const [effort, setEffort] = useState('')
  const [tone, setTone] = useState<Tone>('friendly')
  const [values, setValues] = useState<Values>({ title: '', description: '', hashtags: '' })
  const [running, setRunning] = useState<'models' | ContentField[]>()
  const [status, setStatus] = useState<Status>()
  const turn = useRef<string | undefined>(undefined)
  const problemId = useId()
  useEffect(() => () => {
    if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {})
    turn.current = undefined
  }, [])

  async function run<T>(kind: 'models' | ContentField[], call: (id: string) => Promise<T>): Promise<T | undefined> {
    if (turn.current) return undefined
    const id = crypto.randomUUID()
    turn.current = id
    setRunning(kind)
    setStatus(undefined)
    try {
      const result = await call(id)
      return turn.current === id ? result : undefined
    } catch {
      if (turn.current === id) setStatus('error')
      return undefined
    } finally {
      if (turn.current === id) { turn.current = undefined; setRunning(undefined) }
    }
  }

  async function loadModels() {
    const loaded = await run('models', (id) => Promise.all([
      window.socialith.listGenerationModels(id, workspaceId, locale), window.socialith.readAiDefaults()
    ]))
    if (!loaded) return
    const [result, defaults] = loaded
    if (result.status !== 'ready') { setStatus(result.status); return }
    setModels(result.models)
    const saved = sectionChoice(defaults, 'contentStudio')
    const codex = saved?.provider === 'codex' ? saved : null
    // A saved choice the list does not offer is still selected: the operator sees it and chooses another.
    setModelId(codex?.model ?? (result.models.find(({ isDefault }) => isDefault) ?? result.models[0])?.id ?? '')
    setEffort(codex?.effort ?? '')
  }

  const brief = [fields.caption, fields.script].map((text) => text.trim()).filter(Boolean).join('\n\n')
  async function generate(targets: ContentField[]) {
    const result = await run(targets, (id) => window.socialith.generateContentFields(id, workspaceId, {
      platform: fields.platform, format: fields.format, tone, model: modelId, effort: effort || null, fields: targets, brief, current: values
    }, locale))
    if (!result) return
    if (result.status !== 'completed') { setStatus(result.status); return }
    const { title, description, hashtags } = result.fields
    setValues((previous) => ({
      title: title ?? previous.title, description: description ?? previous.description, hashtags: hashtags?.join(' ') ?? previous.hashtags
    }))
  }

  const model = models?.find(({ id }) => id === modelId)
  const problem = models && modelId ? codexProblem(models, modelId, effort) : null
  const caption = composeCaption(values)
  const fits = caption.length <= MAX_CAPTION_LENGTH
  const busy = running !== undefined
  const canGenerate = !disabled && !busy && Boolean(model && !problem && brief)
  const messages: Record<Status, string> = { ...m.agent.statuses, ...t.outcomes }
  const textareaClass = cn(controlClass, 'h-auto min-h-24 resize-y px-3 py-2')

  return (
    <details className="group rounded-input border border-border p-3"
      onToggle={(event) => { if (event.currentTarget.open && !models && !turn.current) void loadModels() }}>
      <summary className="flex cursor-pointer items-center gap-2 text-label"><Sparkles aria-hidden className="size-4" />{t.heading}</summary>
      <div className="mt-3 grid gap-4">
        <p className="text-caption text-text-secondary">{t.hint}</p>
        {running === 'models' && <p role="status" className="text-caption">{t.loadingModels}</p>}
        {!models && !busy && <Button variant="secondary" className="justify-self-start" onClick={() => void loadModels()}>{t.reloadModels}</Button>}
        {models && (
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="grid gap-1 text-label">{t.model}
              <NativeSelect value={modelId} disabled={busy} {...problemProps(problem === 'model', problemId)}
                onChange={(event) => { setModelId(event.target.value); setEffort('') }}>
                <optgroup label={t.codex}><ModelOptions selected={modelId} codex={models} /></optgroup>
                <optgroup label={t.claude}><option value="claude" disabled>{t.claudeUnavailable}</option></optgroup>
              </NativeSelect>
            </label>
            {model && <EffortSelect model={model} value={effort} problemId={problemId} onChange={setEffort} disabled={busy} />}
            <label className="grid gap-1 text-label">{t.tone}
              <NativeSelect value={tone} disabled={busy} onChange={(event) => setTone(TONES.find((value) => value === event.target.value) ?? tone)}>
                {TONES.map((value) => <option key={value} value={value}>{t.tones[value]}</option>)}
              </NativeSelect>
            </label>
            <ChoiceProblem id={problemId} problem={problem} />
            <p className="text-caption text-text-muted sm:col-span-3">{t.claudeHint}</p>
          </div>
        )}
        {models && !brief && <p className="text-caption text-warning">{t.needsBrief}</p>}
        {models && (
          <div className="flex flex-wrap gap-2">
            <Button disabled={!canGenerate} loading={Array.isArray(running) && running.length > 1}
              onClick={() => void generate([...CONTENT_FIELDS])}>
              {Array.isArray(running) && running.length > 1 ? t.generating : t.generate}
            </Button>
            {Array.isArray(running) && <Button variant="secondary" onClick={() => {
              if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => setStatus('error'))
            }}>{t.cancel}</Button>}
          </div>
        )}
        {status && <p role="status" className="text-sm">{messages[status]}</p>}
        {models && CONTENT_FIELDS.map((field) => {
          const label = t.fields[field]
          const regenerating = Array.isArray(running) && running.length === 1 && running[0] === field
          const props = {
            value: values[field], disabled: disabled || busy,
            onChange: (event: { target: { value: string } }) => setValues((previous) => ({ ...previous, [field]: event.target.value }))
          }
          return (
            <div key={field} className="grid gap-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={`ai-${field}`} className="text-label">{label}</label>
                <Button variant="icon" disabled={!canGenerate} aria-label={t.regenerate(label)} title={t.regenerate(label)}
                  loading={regenerating} onClick={() => void generate([field])}>
                  {!regenerating && <RefreshCw aria-hidden />}
                </Button>
              </div>
              {field === 'description'
                ? <textarea id={`ai-${field}`} className={textareaClass} maxLength={MAX_DESCRIPTION_LENGTH} {...props} />
                : <Input id={`ai-${field}`} maxLength={field === 'title' ? MAX_TITLE_LENGTH : 400} {...props} />}
            </div>
          )
        })}
        {models && (
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <Button variant="secondary" disabled={disabled || busy || !caption || !fits} onClick={() => onApply(caption)}>{t.apply}</Button>
            <span className={cn('text-caption', fits ? 'text-text-muted' : 'text-warning')}>{fits ? t.applyHint : t.tooLong(MAX_CAPTION_LENGTH)}</span>
          </div>
        )}
      </div>
    </details>
  )
}
