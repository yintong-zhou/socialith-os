import { RefreshCw, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input, controlClass } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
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
    const result = await run('models', (id) => window.socialith.listGenerationModels(id, workspaceId, locale))
    if (!result) return
    if (result.status !== 'ready') { setStatus(result.status); return }
    setModels(result.models)
    setModelId((result.models.find(({ isDefault }) => isDefault) ?? result.models[0])?.id ?? '')
    setEffort('')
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
  const effortLabel = (value: string): string => t.efforts[value] ?? value
  const caption = composeCaption(values)
  const fits = caption.length <= MAX_CAPTION_LENGTH
  const busy = running !== undefined
  const canGenerate = !disabled && !busy && Boolean(model && brief)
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
              <NativeSelect value={modelId} disabled={busy} onChange={(event) => { setModelId(event.target.value); setEffort('') }}>
                <optgroup label={t.codex}>{models.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</optgroup>
                <optgroup label={t.claude}><option value="claude" disabled>{t.claudeUnavailable}</option></optgroup>
              </NativeSelect>
            </label>
            {model && model.efforts.length > 1 ? (
              <label className="grid gap-1 text-label">{t.effort}
                <NativeSelect value={effort} disabled={busy} onChange={(event) => setEffort(event.target.value)}>
                  <option value="">{t.effortDefault(effortLabel(model.defaultEffort))}</option>
                  {model.efforts.map((value) => <option key={value} value={value}>{effortLabel(value)}</option>)}
                </NativeSelect>
              </label>
            ) : <p className="grid gap-1 text-label">{t.effort}<span className="text-caption text-text-muted">{t.effortUnavailable}</span></p>}
            <label className="grid gap-1 text-label">{t.tone}
              <NativeSelect value={tone} disabled={busy} onChange={(event) => setTone(TONES.find((value) => value === event.target.value) ?? tone)}>
                {TONES.map((value) => <option key={value} value={value}>{t.tones[value]}</option>)}
              </NativeSelect>
            </label>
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
