import { RefreshCw, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input, controlClass } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useCliStatus } from '@/features/agent/model-select'
import { useCliModels } from '@/features/agent/use-cli-models'
import { ProviderPicker } from '@/features/strategy/ai-panel'
import { toChoice, type Pick, type Sources } from '@/features/strategy/pick'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { SECTION_PROVIDERS, sectionChoice, type AiDefaults } from '../../../../shared/ai-defaults'
import { CLI_PROVIDERS, type CliProvider } from '../../../../shared/ai-provider'
import {
  composeCaption, CONTENT_FIELDS, MAX_DESCRIPTION_LENGTH, MAX_TITLE_LENGTH, TONES,
  type ContentField, type GenerateFieldsResult, type Tone
} from '../../../../shared/content-fields'
import { MAX_CAPTION_LENGTH, type DraftFields } from '../../../../shared/studio'
import type { NicheBrief } from '../../../../shared/niche'
import type { ResearchReference } from '../../../../shared/research'

/** The provider that ran: the picker can change afterwards. */
type Outcome = { status: GenerateFieldsResult['status'] | 'error'; provider: CliProvider }
type Values = Record<ContentField, string>

/**
 * YIN-64: Codex or Claude Code suggests a title, description and hashtags. Applying only fills the caption field;
 * saving a revision is still the write, and approval stays in the editorial review.
 */
export function AiFields({ workspaceId, fields, idea, disabled, onApply }: {
  workspaceId: string; fields: DraftFields; idea: ResearchReference | undefined; disabled: boolean; onApply: (caption: string) => void
}) {
  const { locale, m } = useI18n()
  const t = m.studio.ai
  const ai = m.strategy.ai
  const cliStatus = useCliStatus()
  const clis = { codex: useCliModels('codex', workspaceId), claude: useCliModels('claude', workspaceId) }
  const [defaults, setDefaults] = useState<AiDefaults>()
  const [nicheBrief, setNicheBrief] = useState<NicheBrief | null>()
  const [defaultsFailed, setDefaultsFailed] = useState(false)
  /** Unset until the operator changes it: it then follows the choice saved in Settings. */
  const [picked, setPicked] = useState<Pick>()
  const [tone, setTone] = useState<Tone>('friendly')
  const [values, setValues] = useState<Values>({ title: '', description: '', hashtags: '' })
  const [running, setRunning] = useState<ContentField[]>()
  const [outcome, setOutcome] = useState<Outcome>()
  const turn = useRef<string | undefined>(undefined)
  const opened = useRef(false)
  useEffect(() => () => {
    if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {})
    turn.current = undefined
  }, [])

  async function open() {
    if (opened.current) return
    opened.current = true
    setDefaultsFailed(false)
    // The saved choice comes first: a list must not appear with another provider or model selected.
    try {
      const [savedDefaults, brief] = await Promise.all([
        window.socialith.readAiDefaults(), window.socialith.getNicheBrief(workspaceId)
      ])
      setNicheBrief(brief)
      setDefaults(savedDefaults)
    } catch { setDefaultsFailed(true); opened.current = false; return }
    for (const provider of CLI_PROVIDERS) void clis[provider].load()
  }

  const sources: Sources = {
    codexModels: clis.codex.models, claudeModels: clis.claude.models,
    saved: (provider) => defaults ? sectionChoice(defaults, 'contentStudio', provider) : null
  }
  const pick = picked ?? { provider: (defaults && sectionChoice(defaults, 'contentStudio')?.provider) ?? 'codex', model: '', effort: '' }
  const choice = toChoice(pick, sources)
  const brief = [fields.caption, fields.script].map((text) => text.trim()).filter(Boolean).join('\n\n')
  async function generate(targets: ContentField[]) {
    if (turn.current || !defaults || nicheBrief === undefined || !choice || choice.provider === 'openrouter' || (!brief && !idea)) return
    const { provider, model, effort } = choice
    const id = crypto.randomUUID()
    turn.current = id
    setRunning(targets)
    setOutcome(undefined)
    try {
      const result = await window.socialith.generateContentFields(id, workspaceId, {
        platform: fields.platform, format: fields.format, tone, provider, model, effort: effort ?? null, fields: targets, brief, ideaId: idea?.id ?? null, current: values
      }, locale)
      if (turn.current !== id) return
      if (result.status !== 'completed') { setOutcome({ status: result.status, provider }); return }
      const { title, description, hashtags } = result.fields
      setValues((previous) => ({
        title: title ?? previous.title, description: description ?? previous.description, hashtags: hashtags?.join(' ') ?? previous.hashtags
      }))
    } catch { if (turn.current === id) setOutcome({ status: 'error', provider }) }
    finally { if (turn.current === id) { turn.current = undefined; setRunning(undefined) } }
  }

  const loaded = CLI_PROVIDERS.some((provider) => clis[provider].models)
  const caption = composeCaption(values)
  const fits = caption.length <= MAX_CAPTION_LENGTH
  const busy = running !== undefined
  const canGenerate = !disabled && !busy && Boolean(defaults && nicheBrief !== undefined && choice && (brief || idea))
  const textareaClass = cn(controlClass, 'h-auto min-h-24 resize-y px-3 py-2')

  return (
    <details className="group rounded-input border border-border p-3"
      onToggle={(event) => { if (event.currentTarget.open) void open() }}>
      <summary className="flex cursor-pointer items-center gap-2 text-label"><Sparkles aria-hidden className="size-4" />{t.heading}</summary>
      <div className="mt-3 grid gap-4">
        <p className="text-caption text-text-secondary">{t.hint}</p>
        <div aria-live="polite" className="grid gap-2 empty:hidden">
          {defaultsFailed && <p role="alert" className="text-sm text-danger">{m.agent.statuses.error}</p>}
          {CLI_PROVIDERS.map((provider) => {
            const { loading, status } = clis[provider]
            if (loading) return <p key={provider} role="status" className="text-caption">{ai.loadingCli[provider]}</p>
            return status && <p key={provider} className={provider === pick.provider ? 'text-sm text-danger' : 'text-sm text-text-secondary'}>
              {ai.providers[provider]}: {status === 'timed_out' ? ai.listTimedOut : cliStatus(status, provider)}
            </p>
          })}
        </div>
        <div className="flex flex-wrap gap-2 empty:hidden">
          {defaultsFailed && <Button variant="secondary" onClick={() => void open()}>{t.reloadModels}</Button>}
          {defaults && CLI_PROVIDERS.map((provider) => !clis[provider].models && !clis[provider].loading &&
            <Button key={provider} variant="secondary" disabled={busy} onClick={() => void clis[provider].load()}>{ai.loadCli[provider]}</Button>)}
        </div>
        {loaded && (
          <div className="grid gap-4">
            <ProviderPicker label={t.model} value={pick} onChange={setPicked} providers={SECTION_PROVIDERS.contentStudio} sources={sources} disabled={busy} />
            {/* Same columns as the picker above, so the fields line up. */}
            <div className="grid gap-3 sm:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]">
              <label className="grid min-w-0 gap-1 text-label">{t.tone}
                <NativeSelect value={tone} disabled={busy} onChange={(event) => setTone(TONES.find((value) => value === event.target.value) ?? tone)}>
                  {TONES.map((value) => <option key={value} value={value}>{t.tones[value]}</option>)}
                </NativeSelect>
              </label>
            </div>
          </div>
        )}
        {defaults && nicheBrief !== undefined && <div className="grid gap-1">
          <p className="text-label">{t.context}</p>
          <ul className="list-disc space-y-1 break-words pl-5 text-caption text-text-secondary">
            <li>{t.contextDraft}</li>
            {idea && <li>{t.contextIdea(idea.title)}</li>}
            <li>{!nicheBrief ? t.briefMissing : nicheBrief.decision === 'no_go' ? t.briefNoGo : t.contextBrief(nicheBrief.niche)}</li>
          </ul>
        </div>}
        {loaded && !brief && !idea && <p className="text-caption text-warning">{t.needsTopic}</p>}
        {loaded && (
          <div className="flex flex-wrap gap-2">
            <Button disabled={!canGenerate} loading={running && running.length > 1}
              onClick={() => void generate([...CONTENT_FIELDS])}>
              {running && running.length > 1 ? t.generating : t.generate}
            </Button>
            {running && <Button variant="secondary" onClick={() => {
              if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => setOutcome({ status: 'error', provider: pick.provider === 'claude' ? 'claude' : 'codex' }))
            }}>{t.cancel}</Button>}
          </div>
        )}
        {outcome && <p role="status" className="text-sm">{outcome.status === 'invalid_result' ? t.outcomes.invalid_result : cliStatus(outcome.status, outcome.provider)}</p>}
        {loaded && CONTENT_FIELDS.map((field) => {
          const label = t.fields[field]
          const regenerating = running?.length === 1 && running[0] === field
          const props = {
            value: values[field], disabled: disabled || busy,
            onChange: (event: { target: { value: string } }) => setValues((previous) => ({ ...previous, [field]: event.target.value }))
          }
          return (
            <div key={field} className="grid gap-1">
              <label htmlFor={`ai-${field}`} className="text-label">{label}</label>
              <div className="flex items-start gap-1">
                {field === 'description'
                  ? <textarea id={`ai-${field}`} className={textareaClass} maxLength={MAX_DESCRIPTION_LENGTH} {...props} />
                  : <Input id={`ai-${field}`} maxLength={field === 'title' ? MAX_TITLE_LENGTH : 400} {...props} />}
                <Button variant="icon" disabled={!canGenerate} aria-label={t.regenerate(label)} title={t.regenerate(label)}
                  loading={regenerating} onClick={() => void generate([field])}>
                  {!regenerating && <RefreshCw aria-hidden />}
                </Button>
              </div>
            </div>
          )
        })}
        {loaded && (
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <Button variant="secondary" disabled={disabled || busy || !caption || !fits} onClick={() => onApply(caption)}>{t.apply}</Button>
            <span className={cn('text-caption', fits ? 'text-text-muted' : 'text-warning')}>{fits ? t.applyHint : t.tooLong(MAX_CAPTION_LENGTH)}</span>
          </div>
        )}
      </div>
    </details>
  )
}
