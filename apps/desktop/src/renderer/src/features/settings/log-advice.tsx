import { Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useKeepPage, usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { RunProgress } from '@/features/activity/run-progress'
import { useBusyText } from '@/features/agent/model-select'
import { useCliModels } from '@/features/agent/use-cli-models'
import { ProviderPicker } from '@/features/strategy/ai-panel'
import { toChoice, type Pick, type Sources } from '@/features/strategy/pick'
import { useI18n } from '@/i18n'
import { sectionChoice, SECTION_PROVIDERS, type AiDefaults } from '../../../../shared/ai-defaults'
import { CLI_PROVIDERS, type OpenRouterModel, type ProviderChoice, type ProviderId } from '../../../../shared/ai-provider'
import type { LogAdvice, LogAdvicePreview, LogAdviceResult } from '../../../../shared/log-advice'

type Status = LogAdviceResult['status'] | 'error'
/** The provider that produced the result: the picker can change afterwards. */
type Outcome = { choice: ProviderChoice; result: Exclude<LogAdviceResult, { status: 'preview_changed' }> | { status: 'error' } }

/** Refused before any request, so there is no cost to report. */
const NOT_SENT: Status[] = ['logs_unavailable', 'logs_unreadable', 'workspace_missing', 'declined', 'not_configured', 'configuration_rejected', 'model_unavailable', 'busy']

function useStatusText(): (status: Status, provider: ProviderId) => string {
  const { m } = useI18n()
  const busyText = useBusyText()
  const own: Partial<Record<Status, string>> = m.logs.advice.statuses
  const shared: Partial<Record<Status, string>> = m.strategy.ai.outcomes
  const byProvider: Partial<Record<ProviderId, Partial<Record<string, string>>>> = { claude: m.agent.claudeTurnStatuses, openrouter: m.strategy.ai.openRouterOutcomes }
  return (status, provider) => busyText(status, provider) ?? own[status] ?? byProvider[provider]?.[status] ??
    shared[status] ?? m.logs.advice.statuses.error
}

/** Plain text only: no links, markup or actions come from the answer. */
function AdviceText({ advice }: { advice: LogAdvice }) {
  const { m } = useI18n()
  const t = m.logs.advice
  return (
    <div className="grid gap-3 text-sm break-words">
      <p className="whitespace-pre-wrap">{advice.summary}</p>
      <div className="grid gap-1"><h5 className="text-label">{t.causes}</h5>
        <ul className="grid list-disc gap-1 pl-5">{advice.causes.map(({ cause, confidence }, index) =>
          <li key={index}>{cause} <span className="text-text-secondary">({t.confidence[confidence]})</span></li>)}</ul>
      </div>
      <div className="grid gap-1"><h5 className="text-label">{t.steps}</h5>
        <ol className="grid list-decimal gap-1 pl-5">{advice.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
      </div>
      {advice.missing.length > 0 && <div className="grid gap-1"><h5 className="text-label">{t.missing}</h5>
        <ul className="grid list-disc gap-1 pl-5">{advice.missing.map((entry, index) => <li key={index}>{entry}</li>)}</ul>
      </div>}
    </div>
  )
}

/**
 * AI troubleshooting on the selected entries (YIN-66). The user sees the exact text and its provider first; main compares
 * that text with the log again and confirms paid requests itself. The answer stays in memory and triggers nothing.
 */
export function LogAdvicePanel({ ids, workspaceId, onOpenAi }: {
  ids: string[]
  /** Empty before the first workspace exists. Only the CLIs need one. */
  workspaceId: string
  onOpenAi: () => void
}) {
  const { locale, m } = useI18n()
  const t = m.logs.advice
  const ai = m.strategy.ai
  const statusText = useStatusText()
  const [defaults, setDefaults] = useState<AiDefaults>()
  const clis = { codex: useCliModels('codex', workspaceId), claude: useCliModels('claude', workspaceId) }
  const [openRouterModels, setOpenRouterModels] = useState<OpenRouterModel[]>()
  const [openRouterStatus, setOpenRouterStatus] = useState<Status>()
  const [loadingOpenRouter, setLoadingOpenRouter] = useState(false)
  /** Unset until the operator changes it: it then follows the choice saved in Settings. */
  const [picked, setPicked] = useState<Pick>()
  const [preview, setPreview] = useState<{ key: string; value: LogAdvicePreview }>()
  const [building, setBuilding] = useState(false)
  const [running, setRunning] = useState(false)
  /** The last run, also after its end. `request` is set only while its answer is awaited. */
  const [runId, setRunId] = useState<string>()
  const [defaultsFailed, setDefaultsFailed] = useState(false)
  /** Belongs to the selection and provider it was about, like the preview. */
  const [notice, setNotice] = useState<{ key: string; status: Status }>()
  const [outcome, setOutcome] = useState<Outcome>()
  const opened = useRef(false)
  const mounted = useRef(false)
  const request = useRef<string | undefined>(undefined)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (request.current) void window.socialith.cancelLogAdvice(request.current).catch(() => {})
      request.current = undefined
    }
  }, [])
  useKeepPage(running || outcome !== undefined)
  usePageShown(() => {
    if (!opened.current) return
    void window.socialith.readAiDefaults().then(setDefaults).catch(() => {})
    if (!openRouterModels) void loadOpenRouter()
  })

  async function loadOpenRouter() {
    setLoadingOpenRouter(true)
    setOpenRouterStatus(undefined)
    try {
      // The model list is a network call in main: only fetch it when a key can be used.
      const { configured } = await window.socialith.inspectOpenRouter()
      if (!configured) { setOpenRouterStatus('not_configured'); return }
      const listed = await window.socialith.listOpenRouterModels()
      if (listed.status === 'completed') setOpenRouterModels(listed.models)
      else setOpenRouterStatus(listed.status)
    } catch { setOpenRouterStatus('error') }
    finally { setLoadingOpenRouter(false) }
  }

  async function open() {
    if (opened.current) return
    opened.current = true
    setDefaultsFailed(false)
    // The saved choice comes first: a list must not appear with another provider or model selected.
    try { setDefaults(await window.socialith.readAiDefaults()) } catch { setDefaultsFailed(true); opened.current = false; return }
    // Nothing would cancel a list started after the page is gone.
    if (!mounted.current) return
    for (const provider of CLI_PROVIDERS) void clis[provider].load()
    void loadOpenRouter()
  }

  const sources: Sources = {
    codexModels: clis.codex.models, claudeModels: clis.claude.models, openRouterModels,
    saved: (provider) => defaults ? sectionChoice(defaults, 'troubleshooting', provider) : null
  }
  const pick = picked ?? { provider: (defaults && sectionChoice(defaults, 'troubleshooting')?.provider) ?? 'codex', model: '', effort: '' }
  const choice = toChoice(pick, sources)
  // Any change to what would be sent, or to whom, hides the preview.
  const key = JSON.stringify([locale, choice, [...ids].sort()])
  const shown = preview?.key === key ? preview.value : undefined
  const noticeStatus = notice?.key === key ? notice.status : undefined
  const fail = (status: Status) => setNotice({ key, status })
  const listStatus = (provider: ProviderId): Status | undefined => provider === 'openrouter' ? openRouterStatus : clis[provider].status
  const needsWorkspace = pick.provider !== 'openrouter' && !workspaceId

  async function build() {
    if (!choice || ids.length === 0) return
    setBuilding(true)
    setNotice(undefined)
    try {
      const result = await window.socialith.previewLogAdvice({ ids, choice }, locale)
      if (result.status === 'ready') setPreview({ key, value: result.preview })
      else fail(result.status)
    } catch { fail('error') }
    finally { setBuilding(false) }
  }

  async function send() {
    if (!choice || !shown || request.current) return
    const id = crypto.randomUUID()
    request.current = id
    setRunId(id)
    setRunning(true)
    setNotice(undefined)
    setOutcome(undefined)
    try {
      const result = await window.socialith.requestLogAdvice(id, workspaceId || null, { ids, choice }, shown.token, locale)
      if (request.current !== id) return
      if (result.status === 'preview_changed') {
        setPreview({ key, value: result.preview })
        fail('preview_changed')
      } else setOutcome({ choice, result })
    } catch { if (request.current === id) setOutcome({ choice, result: { status: 'error' } }) }
    finally { if (request.current === id) { request.current = undefined; setRunning(false) } }
  }

  return (
    <details className="rounded-card border bg-surface p-5" onToggle={(event) => { if (event.currentTarget.open) void open() }}>
      <summary className="flex cursor-pointer items-center gap-2 text-section-title"><Sparkles aria-hidden className="size-5" />{t.heading}</summary>
      <div className="mt-4 grid min-w-0 gap-4">
        <p className="text-sm text-text-secondary">{t.hint}</p>
        <p className="text-sm text-text-secondary">{ai.billing}</p>
        <div aria-live="polite" className="grid gap-2 empty:hidden">
          {CLI_PROVIDERS.map((provider) => clis[provider].loading && <p key={provider} className="text-caption">{ai.loadingCli[provider]}</p>)}
          {loadingOpenRouter && <p className="text-caption">{ai.loadingOpenRouter}</p>}
        </div>
        {defaults && <ProviderPicker label={t.provider} value={pick} onChange={setPicked} sources={sources} disabled={running} />}
        {needsWorkspace && <p className="text-sm text-warning">{t.statuses.workspace_missing}</p>}
        {SECTION_PROVIDERS.troubleshooting.map((provider) => {
          const status = listStatus(provider)
          return status && <p key={provider} className={provider === pick.provider ? 'text-sm text-danger' : 'text-sm text-text-secondary'}>
            {ai.providers[provider]}: {status === 'timed_out' ? ai.listTimedOut : statusText(status, provider)}
          </p>
        })}
        <div className="flex flex-wrap gap-2 empty:hidden">
          {defaults && workspaceId && CLI_PROVIDERS.map((provider) => !clis[provider].models && !clis[provider].loading &&
            <Button key={provider} variant="secondary" disabled={running} onClick={() => void clis[provider].load()}>{ai.loadCli[provider]}</Button>)}
          {defaults && !openRouterModels && !loadingOpenRouter &&
            <Button variant="secondary" disabled={running} onClick={() => void loadOpenRouter()}>{ai.loadOpenRouter}</Button>}
          {listStatus(pick.provider) && <Button variant="secondary" onClick={onOpenAi}>{t.setup}</Button>}
        </div>
        {ids.length === 0 && <p className="text-sm text-text-secondary">{t.needsSelection}</p>}
        <Button variant={shown ? 'secondary' : 'primary'} className="justify-self-start" loading={building}
          disabled={!choice || ids.length === 0 || needsWorkspace || building || running} onClick={() => void build()}>{t.preview(ids.length)}</Button>
        <div aria-live="polite" className="grid gap-2 empty:hidden">
          {defaultsFailed && <p role="alert" className="text-sm text-danger">{t.statuses.error}</p>}
          {noticeStatus && <p role={noticeStatus === 'preview_changed' ? 'status' : 'alert'}
            className={noticeStatus === 'preview_changed' ? 'text-sm text-warning' : 'text-sm text-danger'}>{statusText(noticeStatus, pick.provider)}</p>}
        </div>
        {defaultsFailed && <Button variant="secondary" className="justify-self-start" onClick={() => void open()}>{m.logs.refresh}</Button>}
        {shown && choice && <section aria-label={t.previewHeading} className="grid min-w-0 gap-3 rounded-input border p-4">
          <h3 className="text-card-title">{t.previewHeading}</h3>
          <p role="status" className="text-sm break-words">{t.recipient(ai.providers[choice.provider], choice.model)}</p>
          {shown.missing > 0 && <p className="text-sm text-warning">{t.missingEntries(shown.missing)}</p>}
          <pre tabIndex={0} role="region" aria-label={t.previewText}
            className="max-h-80 overflow-auto overscroll-contain rounded-input border bg-surface-raised p-3 font-mono text-caption break-words whitespace-pre-wrap">{shown.text}</pre>
          <p className="text-caption text-text-secondary">{t.alsoSent}</p>
          {choice.provider !== 'openrouter' && <p className="text-caption text-text-secondary">{t.cliAdds[choice.provider]}</p>}
          <Button className="justify-self-start" disabled={running} loading={running} onClick={() => void send()}>
            {running ? t.running : t.send(ai.providers[choice.provider])}
          </Button>
        </section>}
        {/* Not in the preview, which a new selection closes during the run. */}
        <RunProgress runId={runId} />
        <div aria-live="polite" className="grid gap-3 empty:hidden">
          {outcome && <AdviceResult outcome={outcome} />}
        </div>
      </div>
    </details>
  )
}

function AdviceResult({ outcome: { choice, result } }: { outcome: Outcome }) {
  const { m } = useI18n()
  const t = m.logs.advice
  const ai = m.strategy.ai
  const statusText = useStatusText()
  const costUsd = 'costUsd' in result ? result.costUsd : null
  const cost = choice.provider !== 'openrouter' ? ai.planQuota[choice.provider] : costUsd ? ai.cost(costUsd) : ai.costUnavailable
  return (
    <article data-advice className="grid min-w-0 gap-3 rounded-input border p-4">
      <header className="grid gap-1">
        <h4 className="text-card-title break-words">{t.resultHeading}</h4>
        <p className="text-caption break-words text-text-secondary">
          {ai.providers[choice.provider]} · {choice.model}{!NOT_SENT.includes(result.status) && ` · ${cost}`}
        </p>
      </header>
      {result.status === 'completed'
        ? <><p className="text-sm text-warning">{t.disclaimer}</p><AdviceText advice={result.advice} /></>
        : <p className={result.status === 'cancelled' || result.status === 'declined' ? 'text-sm text-text-secondary' : 'text-sm text-danger'}>
          {statusText(result.status, choice.provider)}
        </p>}
    </article>
  )
}
