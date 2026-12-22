import { Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { ChoiceProblem, EffortSelect, ModelOptions } from '@/features/agent/model-select'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import {
  choiceProblem, providerDefault, sectionChoice, type AiDefaults, type ModelLists, type SavedChoice
} from '../../../../shared/ai-defaults'
import type { OpenRouterModel, OpenRouterStatus, ProviderChoice, ProviderId } from '../../../../shared/ai-provider'
import type { CodexModel } from '../../../../shared/content-fields'
import type {
  NicheAssessment, NicheAuthorResult, NicheBriefFields, NicheRunStatus, NicheSuggestionRequest
} from '../../../../shared/niche'
import { currentFields, type Draft } from './draft'
import { AssessmentView } from './niche-ui'

/** Model '' means not picked yet (see resolvePick); effort '' means the model's default. */
type Pick = { provider: ProviderId; model: string; effort: string }
type Status = NicheRunStatus | 'error'
type Run = { critic: ProviderChoice | null; authors: NicheAuthorResult[] }

function useOutcome() {
  const { m } = useI18n()
  const t = m.strategy.ai
  const outcomes: Record<NicheRunStatus, string> = t.outcomes
  return (status: Status, provider?: ProviderId): string =>
    status === 'error' ? m.agent.statuses.error : (provider === 'openrouter' && t.openRouterOutcomes[status]) || outcomes[status]
}

function ProviderPicker({ label, value: pick, onChange, fixed, sources, disabled }: {
  label: string; value: Pick; onChange: (pick: Pick) => void; fixed?: boolean; sources: Sources; disabled: boolean
}) {
  const { m } = useI18n()
  const t = m.strategy.ai
  const { codexModels, openRouterModels } = sources
  const value = resolvePick(pick, sources)
  const codex = value.provider === 'codex' ? codexModels?.find(({ id }) => id === value.model) : undefined
  return (
    <fieldset className="grid gap-3 sm:grid-cols-3" disabled={disabled}>
      <legend className="mb-1 text-label text-text-secondary">{label}</legend>
      {!fixed && (
        <label className="grid gap-1 text-label">{t.provider}
          <NativeSelect value={value.provider}
            onChange={(event) => onChange({ provider: event.target.value === 'openrouter' ? 'openrouter' : 'codex', model: '', effort: '' })}>
            <option value="codex" disabled={!codexModels?.length}>{t.providers.codex}</option>
            <option value="openrouter" disabled={!openRouterModels?.length}>{t.providers.openrouter}</option>
          </NativeSelect>
        </label>
      )}
      <label className={cn('grid min-w-0 gap-1 text-label', fixed && 'sm:col-span-2')}>{fixed ? `${t.providers[value.provider]} · ${t.model}` : t.model}
        <NativeSelect className="w-full" value={value.model} onChange={(event) => onChange({ ...value, model: event.target.value, effort: '' })}>
          {value.provider === 'codex'
            ? <ModelOptions selected={value.model} codex={codexModels} />
            : <ModelOptions selected={value.model} openRouter={openRouterModels} />}
        </NativeSelect>
      </label>
      {codex && <EffortSelect model={codex} value={value.effort} onChange={(effort) => onChange({ ...value, effort })} />}
      <ChoiceProblem problem={value.model ? choiceProblem(value, sources) : null} />
    </fieldset>
  )
}

/** The loaded lists and what the operator saved for a provider: authors follow the Strategy choice, the critic only the provider defaults. */
type Sources = ModelLists & { saved: (provider: ProviderId) => SavedChoice | null }

/** Until the operator picks a model, a pick follows the saved choice, then the provider's own default. Empty while the list is not loaded. */
function resolvePick(pick: Pick, { codexModels, openRouterModels, saved }: Sources): Pick {
  const list = pick.provider === 'codex' ? codexModels : openRouterModels
  if (pick.model || !list) return pick
  const choice = saved(pick.provider)
  if (choice) return { ...pick, model: choice.model, effort: choice.provider === 'codex' ? choice.effort ?? '' : '' }
  return { ...pick, model: ((pick.provider === 'codex' && codexModels?.find(({ isDefault }) => isDefault)) || list[0])?.id ?? '' }
}

/** Null when nothing usable is selected, so a run never starts with a model or effort the list does not offer. */
function toChoice(pick: Pick, sources: Sources): ProviderChoice | null {
  const value = resolvePick(pick, sources)
  const { model, effort } = value
  if (!model || choiceProblem(value, sources)) return null
  // An OpenRouter choice must not carry an effort: the IPC schema is strict.
  return pick.provider === 'codex' ? { provider: 'codex', model, ...(effort && { effort }) } : { provider: 'openrouter', model }
}

type Field = keyof Omit<NicheBriefFields, 'niche'>
const FIELDS: Field[] = ['audience', 'positioning', 'voice', 'pillars', 'formats']

function ResultCard({ author, critic, onApply, onUseAssessment }: {
  author: NicheAuthorResult; critic: ProviderChoice | null
  onApply: (fields: Partial<Draft>) => void; onUseAssessment: (assessment: NicheAssessment) => void
}) {
  const { m } = useI18n()
  const t = m.strategy.ai
  const labels = m.strategy.editor
  const outcome = useOutcome()
  const { choice, brief, assessment, critique } = author
  const cost = (provider: ProviderId, usd: string | null) => provider === 'codex' ? t.planQuota : usd ? t.cost(usd) : t.costUnavailable
  const effort = choice.provider === 'codex' && choice.effort ? ` · ${m.studio.ai.efforts[choice.effort] ?? choice.effort}` : ''
  return (
    <article className="grid min-w-0 gap-4 rounded-card border border-border p-4">
      <header className="grid gap-1">
        <h4 className="text-card-title break-words">{t.providers[choice.provider]} · {choice.model}{effort}</h4>
        <p className={cn('text-sm', author.status === 'completed' ? 'text-text-secondary' : 'text-danger')}>{outcome(author.status, choice.provider)}</p>
        {author.status !== 'declined' && <p className="text-caption text-text-secondary">{cost(choice.provider, author.costUsd)}</p>}
      </header>
      {brief && <>
        <Button variant="secondary" className="justify-self-start" onClick={() => {
          onApply({ niche: brief.niche, audience: brief.audience, positioning: brief.positioning, voice: brief.voice, pillars: [...brief.pillars], formats: brief.formats.map((format) => ({ ...format })) })
          if (assessment) onUseAssessment(assessment)
        }}>{t.applyAll}</Button>
        <dl className="grid gap-3">
          {FIELDS.map((field) => (
            <div key={field} className="grid gap-1 border-t pt-3">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-label">{labels[field]}</dt>
                <Button variant="ghost" className="h-8 px-2" onClick={() => onApply(field === 'pillars' ? { pillars: [...brief.pillars] }
                  : field === 'formats' ? { formats: brief.formats.map((format) => ({ ...format })) } : { [field]: brief[field] })}>
                  {t.apply(labels[field])}
                </Button>
              </div>
              <dd className="text-sm break-words whitespace-pre-wrap">
                {field === 'pillars' ? <ul className="list-disc pl-5">{brief.pillars.map((pillar) => <li key={pillar}>{pillar}</li>)}</ul>
                  : field === 'formats' ? <ul className="grid gap-1">{brief.formats.map((format) => (
                    <li key={format.name}><span className="font-medium">{format.name}</span> · <span className="text-text-secondary">{format.cadence}</span>
                      <span className="block text-text-secondary">{format.description}</span></li>
                  ))}</ul>
                    : brief[field]}
              </dd>
            </div>
          ))}
        </dl>
      </>}
      {assessment && <div className="grid gap-2">
        <AssessmentView assessment={assessment} />
        <Button variant="ghost" className="justify-self-start" onClick={() => onUseAssessment(assessment)}>{t.useAssessment}</Button>
      </div>}
      {critique && critic && (
        <p className="text-caption text-text-secondary">
          {t.critique}: {outcome(critique.status, critic.provider)} · {t.critiqueCost(cost(critic.provider, critique.costUsd))}
        </p>
      )}
    </article>
  )
}

/**
 * YIN-51: AI proposes a brief and assesses the niche. Suggestions stay in memory: the operator applies them to the editor
 * and saves. Main confirms paid OpenRouter calls in a native dialog; the renderer cannot skip it.
 */
export function AiPanel({ workspaceId, draft, onApply, onUseAssessment, onOpenAgent }: {
  workspaceId: string; draft: Draft
  onApply: (fields: Partial<Draft>) => void; onUseAssessment: (assessment: NicheAssessment) => void; onOpenAgent: () => void
}) {
  const { locale, m } = useI18n()
  const t = m.strategy.ai
  const outcome = useOutcome()
  const [codexModels, setCodexModels] = useState<CodexModel[]>()
  const [codexStatus, setCodexStatus] = useState<Status>()
  const [loadingCodex, setLoadingCodex] = useState(false)
  const [openRouter, setOpenRouter] = useState<OpenRouterStatus>()
  const [openRouterModels, setOpenRouterModels] = useState<OpenRouterModel[]>()
  const [openRouterStatus, setOpenRouterStatus] = useState<Status>()
  const [loadingOpenRouter, setLoadingOpenRouter] = useState(false)
  const [defaults, setDefaults] = useState<AiDefaults>()
  const [mode, setMode] = useState<NicheSuggestionRequest['mode']>('single')
  /** Unset until the operator changes it: the provider then follows the Strategy choice saved in Settings. */
  const [singlePick, setSingle] = useState<Pick>()
  const [panelCodex, setPanelCodex] = useState<Pick>({ provider: 'codex', model: '', effort: '' })
  const [panelOpenRouter, setPanelOpenRouter] = useState<Pick>({ provider: 'openrouter', model: '', effort: '' })
  const [criticOn, setCriticOn] = useState(false)
  const [critic, setCritic] = useState<Pick>({ provider: 'codex', model: '', effort: '' })
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<Run>()
  const [error, setError] = useState(false)
  const opened = useRef(false)
  const modelTurn = useRef<string | undefined>(undefined)
  const request = useRef<string | undefined>(undefined)

  useEffect(() => () => {
    if (modelTurn.current) void window.socialith.cancelAgentTurn(modelTurn.current).catch(() => {})
    if (request.current) void window.socialith.cancelNicheSuggestion(request.current).catch(() => {})
    modelTurn.current = undefined
    request.current = undefined
  }, [])

  async function loadCodex() {
    if (modelTurn.current || request.current) return
    const id = crypto.randomUUID()
    modelTurn.current = id
    setLoadingCodex(true)
    setCodexStatus(undefined)
    try {
      const [listed, saved] = await Promise.all([window.socialith.listGenerationModels(id, workspaceId, locale), window.socialith.readAiDefaults()])
      if (modelTurn.current !== id) return
      setDefaults(saved)
      if (listed.status === 'ready') setCodexModels(listed.models)
      else setCodexStatus(listed.status)
    } catch { if (modelTurn.current === id) setCodexStatus('error') }
    finally { if (modelTurn.current === id) { modelTurn.current = undefined; setLoadingCodex(false) } }
  }

  async function loadOpenRouter() {
    setLoadingOpenRouter(true)
    setOpenRouterStatus(undefined)
    try {
      const status = await window.socialith.inspectOpenRouter()
      setOpenRouter(status)
      // The model list is a network call in main: only fetch it when a key can be used.
      if (!status.configured) return
      const [listed, saved] = await Promise.all([window.socialith.listOpenRouterModels(), window.socialith.readAiDefaults()])
      setDefaults(saved)
      if (listed.status === 'completed') setOpenRouterModels([...listed.models].sort((a, b) => a.name.localeCompare(b.name)))
      else setOpenRouterStatus(listed.status)
    } catch { setOpenRouterStatus('error') }
    finally { setLoadingOpenRouter(false) }
  }

  const codexReady = Boolean(codexModels?.length)
  const openRouterReady = Boolean(openRouter?.configured && openRouterModels?.length)
  const lists: ModelLists = { codexModels, openRouterModels: openRouterReady ? openRouterModels : undefined }
  const authorSources: Sources = { ...lists, saved: (provider) => defaults ? sectionChoice(defaults, 'strategy', provider) : null }
  const criticSources: Sources = { ...lists, saved: (provider) => defaults ? providerDefault(defaults, provider) : null }
  const single = singlePick ?? { provider: (defaults && sectionChoice(defaults, 'strategy')?.provider) ?? 'codex', model: '', effort: '' }
  const authors = (mode === 'single' ? [single] : [panelCodex, panelOpenRouter]).map((pick) => toChoice(pick, authorSources))
  const criticChoice = criticOn ? toChoice(critic, criticSources) : null
  const niche = draft.niche.trim()
  const canRun = !running && !loadingCodex && Boolean(niche) && authors.every(Boolean) && (!criticOn || Boolean(criticChoice)) &&
    (mode === 'single' || (codexReady && openRouterReady))

  async function run() {
    if (!canRun) return
    const suggestion: NicheSuggestionRequest = {
      comparisonId: draft.comparisonId || null, niche, current: currentFields(draft), mode,
      authors: authors.filter((value): value is ProviderChoice => value !== null), critic: criticChoice
    }
    const id = crypto.randomUUID()
    request.current = id
    setRunning(true)
    setResult(undefined)
    setError(false)
    try {
      const value = await window.socialith.suggestNicheBrief(id, workspaceId, suggestion, locale)
      if (request.current === id) setResult({ critic: suggestion.critic, authors: value.authors })
    } catch { if (request.current === id) setError(true) }
    finally { if (request.current === id) { request.current = undefined; setRunning(false) } }
  }

  const pickerProps = { sources: authorSources, disabled: running }
  return (
    <details className="group rounded-card border bg-surface p-5"
      onToggle={(event) => {
        if (!event.currentTarget.open || opened.current) return
        opened.current = true
        void loadCodex()
        void loadOpenRouter()
      }}>
      <summary className="flex cursor-pointer items-center gap-2 text-section-title"><Sparkles aria-hidden className="size-5" />{t.heading}</summary>
      <div className="mt-4 grid gap-4">
        <p className="text-sm text-text-secondary">{t.hint}</p>
        <p className="text-sm text-text-secondary">{t.billing}</p>
        <div className="grid gap-2" aria-live="polite">
          {loadingCodex && <p role="status" className="text-caption">{t.loadingCodex}</p>}
          {codexStatus && <p className="text-sm text-danger">{outcome(codexStatus, 'codex')}</p>}
          {loadingOpenRouter && <p role="status" className="text-caption">{t.loadingOpenRouter}</p>}
          {openRouterStatus && <p className="text-sm text-danger">{outcome(openRouterStatus, 'openrouter')}</p>}
        </div>
        <div className="flex flex-wrap gap-2 empty:hidden">
          {!codexModels && !loadingCodex && <Button variant="secondary" onClick={() => void loadCodex()}>{t.loadCodex}</Button>}
          {openRouter?.configured && !openRouterModels && !loadingOpenRouter &&
            <Button variant="secondary" onClick={() => void loadOpenRouter()}>{t.loadOpenRouter}</Button>}
        </div>
        {openRouter && !openRouter.configured && (
          <div className="flex flex-wrap items-center gap-3 rounded-input border border-border p-3">
            <p className="min-w-0 flex-1 text-sm text-text-secondary">{t.openRouterMissing}</p>
            <Button variant="secondary" onClick={onOpenAgent}>{t.openRouterSetup}</Button>
          </div>
        )}
        <label className="grid gap-1 text-label sm:max-w-xs">{t.mode}
          <NativeSelect value={mode} disabled={running} onChange={(event) => setMode(event.target.value === 'panel' ? 'panel' : 'single')}>
            <option value="single">{t.modes.single}</option>
            <option value="panel" disabled={!codexReady || !openRouterReady}>{t.modes.panel}</option>
          </NativeSelect>
        </label>
        {mode === 'single'
          ? <ProviderPicker label={t.author} value={single} onChange={setSingle} {...pickerProps} />
          : <>
            <ProviderPicker label={t.codexAuthor} value={panelCodex} onChange={setPanelCodex} fixed {...pickerProps} />
            <ProviderPicker label={t.openRouterAuthor} value={panelOpenRouter} onChange={setPanelOpenRouter} fixed {...pickerProps} />
          </>}
        <div className="grid gap-3">
          <label className="flex items-center gap-2 text-label">
            <input type="checkbox" className="accent-primary" checked={criticOn} disabled={running} onChange={(event) => setCriticOn(event.target.checked)} />
            {t.critic}
          </label>
          <p className="text-caption text-text-secondary">{t.criticHint}</p>
          {criticOn && <ProviderPicker label={t.criticLabel} value={critic} onChange={setCritic} sources={criticSources} disabled={running} />}
        </div>
        {!niche && <p className="text-caption text-warning">{t.needsNiche}</p>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={!canRun} loading={running} onClick={() => void run()}>{running ? t.running : t.run}</Button>
          {running && <Button variant="secondary" onClick={() => {
            if (request.current) void window.socialith.cancelNicheSuggestion(request.current).catch(() => setError(true))
          }}>{t.cancel}</Button>}
        </div>
        <div aria-live="polite" className="grid gap-3">
          {running && <p role="status" className="sr-only">{t.running}</p>}
          {error && <p role="alert" className="text-sm text-danger">{m.agent.statuses.error}</p>}
          {result && <>
            <h3 className="text-card-title">{t.results}</h3>
            <div className={cn('grid gap-4', result.authors.length > 1 && 'lg:grid-cols-2')}>
              {result.authors.map((author) => <ResultCard key={author.choice.provider} author={author} critic={result.critic}
                onApply={onApply} onUseAssessment={onUseAssessment} />)}
            </div>
          </>}
        </div>
      </div>
    </details>
  )
}
