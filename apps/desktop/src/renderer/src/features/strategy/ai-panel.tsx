import { ChevronDown, Sparkles } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useKeepPage, usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { InfoNote } from '@/components/ui/info-note'
import { NativeSelect } from '@/components/ui/native-select'
import { RunProgress } from '@/features/activity/run-progress'
import { ChoiceProblem, EffortSelect, ModelIdField, ModelOptions, problemProps, useBusyText, useChoiceLabel } from '@/features/agent/model-select'
import { useCliModels } from '@/features/agent/use-cli-models'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { choiceProblem, cliModels, sectionChoice, SECTION_PROVIDERS, type AiDefaults, type ModelLists } from '../../../../shared/ai-defaults'
import { CLI_PROVIDERS, type ApiKeyStatus, type OpenRouterModel, type ProviderChoice, type ProviderId } from '../../../../shared/ai-provider'
import {
  NICHE_GOALS, type NicheAssessment, type NicheAuthorResult, type NicheBriefFields, type NicheGoal, type NicheRunStatus, type NicheSuggestionRequest
} from '../../../../shared/niche'
import { currentFields, type Draft } from './draft'
import { AssessmentView } from './niche-ui'
import { authorSources, criticSources, resolvePick, toChoice, type Pick, type Sources } from './pick'

type Status = NicheRunStatus | 'error'
type Run = { critic: ProviderChoice | null; authors: NicheAuthorResult[] }

export function useOutcome() {
  const { m } = useI18n()
  const t = m.strategy.ai
  const busyText = useBusyText()
  const outcomes: Record<NicheRunStatus, string> = t.outcomes
  const own: Partial<Record<ProviderId, Partial<Record<string, string>>>> = { claude: m.agent.claudeTurnStatuses, openrouter: t.openRouterOutcomes }
  return (status: Status, provider?: ProviderId): string =>
    status === 'error' ? m.agent.statuses.error : busyText(status, provider) ?? ((provider && own[provider]?.[status]) || outcomes[status])
}

/** What a run cost: the plan it used, or what OpenRouter reported. */
export function useCost(): (provider: ProviderId, usd: string | null) => string {
  const t = useI18n().m.strategy.ai
  return (provider, usd) => provider !== 'openrouter' ? t.planQuota[provider] : usd ? t.cost(usd) : t.costUnavailable
}

export function ProviderPicker({ label, value: pick, onChange, fixed, providers = SECTION_PROVIDERS.strategy, sources, disabled }: {
  label: string; value: Pick; onChange: (pick: Pick) => void; fixed?: boolean; providers?: readonly ProviderId[]; sources: Sources; disabled: boolean
}) {
  const { m } = useI18n()
  const t = m.strategy.ai
  const problemId = useId()
  const value = resolvePick(pick, sources)
  const problem = value.model ? choiceProblem(value, sources) : null
  const models = value.provider === 'openrouter' ? undefined : cliModels(sources, value.provider)
  const cliModel = models?.find(({ id }) => id === value.model)
  const available = (provider: ProviderId) => Boolean((provider === 'openrouter' ? sources.openRouterModels : cliModels(sources, provider))?.length)
  return (
    <fieldset className="grid gap-3 @lg:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]" disabled={disabled}>
      {/* A legend that only repeats the field label below it stays for screen readers. */}
      <legend className={cn('mb-2 text-label text-text-secondary', label === t.model && 'sr-only')}>{label}</legend>
      {!fixed && (
        <label className="grid gap-1 text-label">{t.provider}
          <NativeSelect value={value.provider}
            onChange={(event) => onChange({ provider: providers.find((name) => name === event.target.value) ?? value.provider, model: '', effort: '' })}>
            {providers.map((name) => <option key={name} value={name} disabled={!available(name)}>{t.providers[name]}</option>)}
          </NativeSelect>
        </label>
      )}
      <label className={cn('grid min-w-0 gap-1 text-label', fixed && '@lg:col-span-2')}>{fixed ? `${t.providers[value.provider]} · ${t.model}` : t.model}
        <NativeSelect className="w-full" value={value.model} {...problemProps(problem === 'model', problemId)}
          onChange={(event) => onChange({ ...value, model: event.target.value, effort: '' })}>
          {value.provider === 'openrouter'
            ? <ModelOptions selected={value.model} openRouter={sources.openRouterModels} />
            : <ModelOptions selected={value.model} codex={models} />}
        </NativeSelect>
      </label>
      {cliModel && <EffortSelect model={cliModel} value={value.effort} problemId={problemId} onChange={(effort) => onChange({ ...value, effort })} />}
      {value.provider === 'openrouter' && sources.openRouterModels &&
        <div className="col-span-full"><ModelIdField models={sources.openRouterModels} onPick={(model) => onChange({ ...value, model, effort: '' })} /></div>}
      <ChoiceProblem id={problemId} problem={problem} />
    </fieldset>
  )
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
  const cost = useCost()
  const effort = choice.provider !== 'openrouter' && choice.effort ? ` · ${m.studio.ai.efforts[choice.effort] ?? choice.effort}` : ''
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
                <Button variant="ghost" className="min-h-8 px-2" onClick={() => onApply(field === 'pillars' ? { pillars: [...brief.pillars] }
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
        <Button variant="ghost" className="-ml-2 justify-self-start px-2" onClick={() => onUseAssessment(assessment)}>{t.useAssessment}</Button>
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
  const notes = m.notes.strategy
  const describe = useChoiceLabel()
  const outcome = useOutcome()
  const clis = { codex: useCliModels('codex', workspaceId), claude: useCliModels('claude', workspaceId) }
  // A list has its own, shorter limit than a run.
  const listOutcome = (status: Status, provider: ProviderId) => status === 'timed_out' ? t.listTimedOut : outcome(status, provider)
  const [openRouter, setOpenRouter] = useState<ApiKeyStatus>()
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
  const [goal, setGoal] = useState<NicheGoal | ''>('')
  const [advanced, setAdvanced] = useState(false)
  const [running, setRunning] = useState(false)
  /** The last run, also after its end. `request` is set only while its answer is awaited. */
  const [runId, setRunId] = useState<string>()
  const [result, setResult] = useState<Run>()
  const [error, setError] = useState(false)
  const modeId = useId()
  const problemId = useId()
  const opened = useRef(false)
  const request = useRef<string | undefined>(undefined)

  useEffect(() => () => {
    if (request.current) void window.socialith.cancelNicheSuggestion(request.current).catch(() => {})
    request.current = undefined
  }, [])
  useKeepPage(running || result !== undefined)
  usePageShown(() => {
    if (!opened.current) return
    void window.socialith.readAiDefaults().then(setDefaults).catch(() => {})
    if (!openRouterModels) void loadOpenRouter()
  })

  async function open() {
    if (opened.current) return
    opened.current = true
    setError(false)
    // The saved choice comes first: a list must not appear with another provider or model selected.
    try { setDefaults(await window.socialith.readAiDefaults()) } catch { setError(true); opened.current = false; return }
    for (const provider of CLI_PROVIDERS) void clis[provider].load()
    void loadOpenRouter()
  }

  async function loadOpenRouter() {
    setLoadingOpenRouter(true)
    setOpenRouterStatus(undefined)
    try {
      const status = await window.socialith.inspectOpenRouter()
      setOpenRouter(status)
      // The model list is a network call in main: only fetch it when a key can be used.
      if (!status.configured) return
      const listed = await window.socialith.listOpenRouterModels()
      if (listed.status === 'completed') setOpenRouterModels([...listed.models].sort((a, b) => a.name.localeCompare(b.name)))
      else setOpenRouterStatus(listed.status)
    } catch { setOpenRouterStatus('error') }
    finally { setLoadingOpenRouter(false) }
  }

  const codexReady = Boolean(clis.codex.models?.length)
  const openRouterReady = Boolean(openRouter?.configured && openRouterModels?.length)
  const lists: ModelLists = { codexModels: clis.codex.models, claudeModels: clis.claude.models, openRouterModels: openRouterReady ? openRouterModels : undefined }
  const forAuthors = authorSources(lists, defaults)
  const forCritic = criticSources(lists, defaults)
  const single = singlePick ?? { provider: (defaults && sectionChoice(defaults, 'strategy')?.provider) ?? 'codex', model: '', effort: '' }
  const authorPicks = mode === 'single' ? [single] : [panelCodex, panelOpenRouter]
  const authors = authorPicks.map((pick) => toChoice(pick, forAuthors))
  const criticChoice = criticOn ? toChoice(critic, forCritic) : null
  const niche = draft.niche.trim()
  // With the options closed, what the run will use and why it cannot start must still be on the page.
  const resolved = [...authorPicks.map((pick) => resolvePick(pick, forAuthors)), ...(criticOn ? [resolvePick(critic, forCritic)] : [])]
  const inUse = new Set(resolved.map(({ provider }) => provider))
  // Each CLI has its own slot: the list of one that this run does not use keeps nothing waiting.
  const loadingCli = CLI_PROVIDERS.some((provider) => inUse.has(provider) && clis[provider].loading)
  const canRun = !running && !loadingCli && Boolean(niche) && authors.every(Boolean) && (!criticOn || Boolean(criticChoice)) &&
    (mode === 'single' || (codexReady && openRouterReady))
  const shown = (provider: ProviderId) => advanced || inUse.has(provider)
  const problem = resolved.map((pick) => pick.model ? choiceProblem(pick, lists) : null).find(Boolean) ?? null
  const label = ({ provider, model, effort }: Pick) =>
    model ? describe(provider === 'openrouter' ? { provider, model } : { provider, model, effort: effort || null })
      : provider === 'codex' ? describe(null) : t.providers[provider]

  async function run() {
    if (!canRun) return
    const suggestion: NicheSuggestionRequest = {
      comparisonId: draft.comparisonId || null, niche, ...(goal && { goal }), current: currentFields(draft), mode,
      authors: authors.filter((value): value is ProviderChoice => value !== null), critic: criticChoice
    }
    const id = crypto.randomUUID()
    request.current = id
    setRunId(id)
    setRunning(true)
    setResult(undefined)
    setError(false)
    try {
      const value = await window.socialith.suggestNicheBrief(id, workspaceId, suggestion, locale)
      if (request.current === id) setResult({ critic: suggestion.critic, authors: value.authors })
    } catch { if (request.current === id) setError(true) }
    finally { if (request.current === id) { request.current = undefined; setRunning(false) } }
  }

  const pickerProps = { sources: forAuthors, disabled: running }
  return (
    <details className="group rounded-card border bg-surface p-5"
      onToggle={(event) => {
        if (event.currentTarget.open) void open()
      }}>
      <summary className="flex cursor-pointer items-center gap-2 text-section-title"><Sparkles aria-hidden className="size-5" />{t.heading}
        <ChevronDown aria-hidden className="ml-auto size-5 text-text-secondary transition-transform duration-(--duration-fast) ease-brand group-open:rotate-180" />
      </summary>
      <div className="mt-4 grid gap-4">
        <p className="text-sm text-text-secondary">{t.hint}</p>
        <p className="text-sm text-text-secondary">{t.billing}</p>
        <div className="grid gap-2 empty:absolute" aria-live="polite">
          {CLI_PROVIDERS.map((provider) => {
            const { loading, status } = clis[provider]
            if (!shown(provider)) return null
            if (loading) return <p key={provider} role="status" className="text-caption">{t.loadingCli[provider]}</p>
            return status && <p key={provider} className="text-sm text-danger">{t.providers[provider]}: {listOutcome(status, provider)}</p>
          })}
          {shown('openrouter') && loadingOpenRouter && <p role="status" className="text-caption">{t.loadingOpenRouter}</p>}
          {shown('openrouter') && openRouterStatus && <p className="text-sm text-danger">{listOutcome(openRouterStatus, 'openrouter')}</p>}
        </div>
        <div className="flex flex-wrap gap-2 empty:hidden">
          {defaults && CLI_PROVIDERS.map((provider) => shown(provider) && !clis[provider].models && !clis[provider].loading &&
            <Button key={provider} variant="secondary" disabled={running} onClick={() => void clis[provider].load()}>{t.loadCli[provider]}</Button>)}
          {!defaults && error && <Button variant="secondary" onClick={() => void open()}>{m.strategy.retry}</Button>}
          {shown('openrouter') && openRouter?.configured && !openRouterModels && !loadingOpenRouter &&
            <Button variant="secondary" onClick={() => void loadOpenRouter()}>{t.loadOpenRouter}</Button>}
        </div>
        {shown('openrouter') && openRouter && !openRouter.configured && (
          <div className="flex flex-wrap items-center gap-3 rounded-input border border-border p-3">
            <p className="min-w-0 flex-1 basis-56 text-sm text-text-secondary">{t.openRouterMissing}</p>
            <Button variant="secondary" onClick={onOpenAgent}>{t.openRouterSetup}</Button>
          </div>
        )}
        {defaults && <p className="text-sm break-words text-text-secondary">{t.model}: <span className="text-text">{resolved.map(label).join(' + ')}</span></p>}
        {!advanced && <ChoiceProblem id={problemId} problem={problem} />}
        {!niche && <p className="text-caption text-warning">{t.needsNiche}</p>}
        <Button className="justify-self-start" disabled={!canRun} loading={running} onClick={() => void run()}>{running ? t.running : t.run}</Button>
        <RunProgress runId={runId} />
        <details onToggle={(event) => setAdvanced(event.currentTarget.open)}>
          <summary className="cursor-pointer text-label">{notes.advanced}</summary>
          <div className="mt-3 grid gap-4">
            <label className="grid gap-1 text-label @md:max-w-xs">{notes.guided.goal}
              <NativeSelect value={goal} disabled={running} onChange={(event) => setGoal(NICHE_GOALS.find((value) => value === event.target.value) ?? '')}>
                {(['', ...NICHE_GOALS] as const).map((value) => <option key={value} value={value}>{notes.guided.goals[value || 'none']}</option>)}
              </NativeSelect>
            </label>
            <div className="grid gap-1 @md:max-w-xs">
              <div className="flex items-center gap-1"><label htmlFor={modeId} className="text-label">{t.mode}</label><InfoNote about={t.mode}><p>{notes.panel}</p></InfoNote></div>
              <NativeSelect id={modeId} value={mode} disabled={running} onChange={(event) => setMode(event.target.value === 'panel' ? 'panel' : 'single')}>
                <option value="single">{t.modes.single}</option>
                <option value="panel" disabled={!codexReady || !openRouterReady}>{t.modes.panel}</option>
              </NativeSelect>
            </div>
            {mode === 'single'
              ? <ProviderPicker label={t.author} value={single} onChange={setSingle} {...pickerProps} />
              : <>
                <ProviderPicker label={t.codexAuthor} value={panelCodex} onChange={setPanelCodex} fixed {...pickerProps} />
                <ProviderPicker label={t.openRouterAuthor} value={panelOpenRouter} onChange={setPanelOpenRouter} fixed {...pickerProps} />
              </>}
            <div className="grid gap-3">
              <div className="flex items-center gap-1">
                <label className="flex items-center gap-2 text-label">
                  <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={criticOn} disabled={running} onChange={(event) => setCriticOn(event.target.checked)} />
                  {t.critic}
                </label>
                <InfoNote about={t.criticLabel}><p>{t.criticHint}</p></InfoNote>
              </div>
              {criticOn && <ProviderPicker label={t.criticLabel} value={critic} onChange={setCritic} sources={forCritic} disabled={running} />}
            </div>
          </div>
        </details>
        <div aria-live="polite" className="grid gap-3 empty:absolute">
          {error && <p role="alert" className="text-sm text-danger">{m.agent.statuses.error}</p>}
          {result && <>
            <h3 className="text-card-title">{t.results}</h3>
            <div className={cn('grid gap-4', result.authors.length > 1 && '@3xl:grid-cols-2')}>
              {result.authors.map((author) => <ResultCard key={author.choice.provider} author={author} critic={result.critic}
                onApply={onApply} onUseAssessment={onUseAssessment} />)}
            </div>
          </>}
        </div>
      </div>
    </details>
  )
}
