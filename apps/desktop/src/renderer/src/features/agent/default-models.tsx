import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { choiceProblem, type AiDefaults, type AiDefaultsPatch } from '../../../../shared/ai-defaults'
import type { OpenRouterModel, OpenRouterModelsResult } from '../../../../shared/ai-provider'
import type { CodexModel, ModelListResult } from '../../../../shared/content-fields'
import { ChoiceProblem, EffortSelect, ModelOptions, problemProps, useChoiceLabel } from './model-select'
import { SectionModels } from './section-models'

type CodexStatus = Exclude<ModelListResult['status'], 'ready'> | 'error'
type OpenRouterStatus = Exclude<OpenRouterModelsResult['status'], 'completed'> | 'error'

/** One default model per provider (YIN-67) and an optional one per section (YIN-68). Lists load only on request: the Codex one takes the single session slot. */
export function DefaultModels({ workspaceId }: { workspaceId: string }) {
  const { locale, m } = useI18n()
  const t = m.aiDefaults
  const ai = m.strategy.ai
  const describe = useChoiceLabel()
  const id = useId()
  const [defaults, setDefaults] = useState<AiDefaults>()
  const [message, setMessage] = useState<'saved' | 'error'>()
  const [codexModels, setCodexModels] = useState<CodexModel[]>()
  const [codexStatus, setCodexStatus] = useState<CodexStatus>()
  const [loadingCodex, setLoadingCodex] = useState(false)
  const [openRouterModels, setOpenRouterModels] = useState<OpenRouterModel[]>()
  const [openRouterStatus, setOpenRouterStatus] = useState<OpenRouterStatus>()
  const [loadingOpenRouter, setLoadingOpenRouter] = useState(false)
  const turn = useRef<string | undefined>(undefined)

  useEffect(() => {
    let active = true
    window.socialith.readAiDefaults().then((value) => { if (active) setDefaults(value) }, () => { if (active) setMessage('error') })
    return () => {
      active = false
      if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {})
      turn.current = undefined
    }
  }, [])

  async function save(patch: AiDefaultsPatch) {
    setMessage(undefined)
    try {
      setDefaults(await window.socialith.saveAiDefaults(patch))
      setMessage('saved')
    } catch { setMessage('error') }
  }

  async function loadCodex() {
    if (turn.current) return
    const id = crypto.randomUUID()
    turn.current = id
    setLoadingCodex(true)
    setCodexStatus(undefined)
    try {
      const listed = await window.socialith.listGenerationModels(id, workspaceId, locale)
      if (turn.current !== id) return
      if (listed.status === 'ready') setCodexModels(listed.models)
      else setCodexStatus(listed.status)
    } catch { if (turn.current === id) setCodexStatus('error') }
    finally { if (turn.current === id) { turn.current = undefined; setLoadingCodex(false) } }
  }

  async function loadOpenRouter() {
    setLoadingOpenRouter(true)
    setOpenRouterStatus(undefined)
    try {
      // Checked on each click: the key can change in the card on this page. No key, no network call.
      const { configured } = await window.socialith.inspectOpenRouter()
      if (!configured) { setOpenRouterModels(undefined); setOpenRouterStatus('not_configured'); return }
      const listed = await window.socialith.listOpenRouterModels()
      if (listed.status === 'completed') setOpenRouterModels(listed.models)
      else setOpenRouterStatus(listed.status)
    } catch { setOpenRouterStatus('error') }
    finally { setLoadingOpenRouter(false) }
  }

  const codex = defaults?.codex ?? null
  const openRouter = defaults?.openRouter ?? null
  const codexModel = codexModels?.find(({ id }) => id === codex?.model)
  const lists = { codexModels, openRouterModels }
  const codexProblem = codex && choiceProblem({ provider: 'codex', ...codex }, lists)
  const openRouterProblem = openRouter && choiceProblem({ provider: 'openrouter', ...openRouter }, lists)

  return (
    <Card className="grid gap-5">
      <div className="grid gap-1">
        <h2 className="text-base font-semibold">{t.heading}</h2>
        <p className="text-sm text-text-secondary">{t.intro}</p>
      </div>
      <ProviderDefault name={ai.providers.codex} saved={defaults && describe(codex && { provider: 'codex', ...codex })}
        error={codexStatus && m.agent.statuses[codexStatus]} hint={workspaceId ? undefined : t.needsWorkspace}
        load={<Button variant="secondary" loading={loadingCodex} disabled={!workspaceId || loadingCodex} onClick={() => void loadCodex()}>
          {loadingCodex ? ai.loadingCodex : ai.loadCodex}
        </Button>}
        reset={<Button variant="ghost" disabled={!codex} onClick={() => void save({ codex: null })}>{t.resetCodex}</Button>}>
        {defaults && codexModels && <>
          <label className="grid min-w-0 gap-1 text-label">{ai.model}
            <NativeSelect className="w-full" value={codex?.model ?? ''} {...problemProps(codexProblem === 'model', `${id}-codex`)} onChange={({ target: { value } }) =>
              void save({ codex: value ? { model: value, effort: null } : null })}>
              <option value="">{t.codexDefault(codexModels.find(({ isDefault }) => isDefault)?.name)}</option>
              <ModelOptions selected={codex?.model ?? ''} codex={codexModels} />
            </NativeSelect>
          </label>
          {codex && codexModel && <EffortSelect model={codexModel} value={codex.effort ?? ''} problemId={`${id}-codex`}
            onChange={(value) => void save({ codex: { model: codex.model, effort: value || null } })} />}
          <ChoiceProblem id={`${id}-codex`} problem={codexProblem} />
        </>}
      </ProviderDefault>
      <ProviderDefault name={ai.providers.openrouter} saved={defaults && (openRouter ? describe({ provider: 'openrouter', ...openRouter }) : t.openRouterDefault)}
        error={openRouterStatus && (openRouterStatus === 'error' ? t.error : openRouterStatus === 'timed_out' ? ai.listTimedOut
          : ai.openRouterOutcomes[openRouterStatus] ?? ai.outcomes[openRouterStatus])}
        load={<Button variant="secondary" loading={loadingOpenRouter} disabled={loadingOpenRouter} onClick={() => void loadOpenRouter()}>
          {loadingOpenRouter ? ai.loadingOpenRouter : ai.loadOpenRouter}
        </Button>}
        reset={<Button variant="ghost" disabled={!openRouter} onClick={() => void save({ openRouter: null })}>{t.resetOpenRouter}</Button>}>
        {defaults && openRouterModels && <>
          <label className="grid min-w-0 gap-1 text-label sm:col-span-full">{ai.model}
            <NativeSelect className="w-full" value={openRouter?.model ?? ''} {...problemProps(openRouterProblem === 'model', `${id}-openrouter`)} onChange={({ target: { value } }) =>
              void save({ openRouter: value ? { model: value } : null })}>
              <option value="">{t.openRouterDefault}</option>
              <ModelOptions selected={openRouter?.model ?? ''} openRouter={openRouterModels} />
            </NativeSelect>
          </label>
          <ChoiceProblem id={`${id}-openrouter`} problem={openRouterProblem} />
        </>}
      </ProviderDefault>
      {defaults && <SectionModels defaults={defaults} lists={lists} onSave={(patch) => void save(patch)} />}
      <div aria-live="polite">
        {message && <p role={message === 'saved' ? 'status' : 'alert'}
          className={cn('text-sm', message === 'saved' ? 'text-success' : 'text-danger')}>{t[message]}</p>}
      </div>
    </Card>
  )
}

function ProviderDefault({ name, saved, error, hint, load, reset, children }: {
  name: string; saved?: string; error?: string; hint?: string; load: ReactNode; reset: ReactNode; children: ReactNode
}) {
  const { m } = useI18n()
  return (
    <div role="group" aria-label={name} className="grid min-w-0 gap-3 border-t pt-4">
      <h3 className="text-sm font-semibold">{name}</h3>
      {saved && <p className="text-sm break-words text-text-secondary">{m.aiDefaults.current}: <span className="text-text">{saved}</span></p>}
      <div className="grid gap-3 empty:hidden sm:grid-cols-2">{children}</div>
      <div className="flex flex-wrap gap-2">{load}{reset}</div>
      {hint && <p className="text-caption text-text-secondary">{hint}</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  )
}
