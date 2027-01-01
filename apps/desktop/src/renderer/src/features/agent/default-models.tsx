import { useEffect, useId, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { choiceProblem, cliModels, type AiDefaults, type AiDefaultsPatch } from '../../../../shared/ai-defaults'
import { CLI_PROVIDERS } from '../../../../shared/ai-provider'
import { ChoiceProblem, EffortSelect, ModelIdField, ModelOptions, problemProps, useChoiceLabel, useCliStatus } from './model-select'
import { SectionModels } from './section-models'
import { useCliModels } from './use-cli-models'
import { useOpenRouterModels } from './use-openrouter-models'

/**
 * One default model per provider (YIN-67) and an optional one per section (YIN-68). A CLI list loads only on request, because it
 * takes that CLI's single session slot. The OpenRouter list loads on its own, here and after each change of the key.
 */
export function DefaultModels({ workspaceId, keyChanges }: { workspaceId: string; keyChanges: number }) {
  const { m } = useI18n()
  const t = m.aiDefaults
  const ai = m.strategy.ai
  const describe = useChoiceLabel()
  const cliStatus = useCliStatus()
  const id = useId()
  const [defaults, setDefaults] = useState<AiDefaults>()
  const [message, setMessage] = useState<'saved' | 'error'>()
  const clis = { codex: useCliModels('codex', workspaceId), claude: useCliModels('claude', workspaceId) }
  const { models: openRouterModels, status: openRouterStatus, loading: loadingOpenRouter, load: loadOpenRouter } = useOpenRouterModels()

  useEffect(() => {
    let active = true
    window.socialith.readAiDefaults().then((value) => { if (active) setDefaults(value) }, () => { if (active) setMessage('error') })
    return () => { active = false }
  }, [])
  useEffect(() => { void loadOpenRouter() }, [loadOpenRouter, keyChanges])

  async function save(patch: AiDefaultsPatch) {
    setMessage(undefined)
    try {
      setDefaults(await window.socialith.saveAiDefaults(patch))
      setMessage('saved')
    } catch { setMessage('error') }
  }

  const openRouter = defaults?.openRouter ?? null
  const lists = { codexModels: clis.codex.models, claudeModels: clis.claude.models, openRouterModels }
  const noKey = openRouterStatus === 'not_configured'
  const openRouterProblem = openRouter && choiceProblem({ provider: 'openrouter', ...openRouter }, lists)

  return (
    <Card className="grid grid-cols-1 gap-5">
      <div className="grid gap-1">
        <div className="flex items-center gap-1">
          <h2 className="text-card-title">{t.heading}</h2>
          <InfoNote about={t.heading}><p>{m.notes.measure.settings.models}</p></InfoNote>
        </div>
        <p className="text-sm text-text-secondary">{t.intro}</p>
      </div>
      {CLI_PROVIDERS.map((provider) => {
        const { status, loading, load } = clis[provider]
        const models = cliModels(lists, provider)
        const saved = defaults?.[provider] ?? null
        const model = models?.find(({ id }) => id === saved?.model)
        const problem = saved && choiceProblem({ provider, ...saved }, lists)
        const problemId = `${id}-${provider}`
        return (
          <ProviderDefault key={provider} name={ai.providers[provider]} saved={defaults && (saved ? describe({ provider, ...saved }) : t.cliDefault[provider]())}
            error={status && cliStatus(status, provider)} hint={workspaceId ? undefined : t.needsWorkspace}
            load={<Button variant="secondary" loading={loading} disabled={!workspaceId || loading} onClick={() => void load()}>
              {loading ? ai.loadingCli[provider] : ai.loadCli[provider]}
            </Button>}
            reset={<Button variant="ghost" disabled={!saved} onClick={() => void save({ [provider]: null })}>{t.resetCli[provider]}</Button>}>
            {defaults && models && <>
              <label className="grid min-w-0 gap-1 text-label">{ai.model}
                <NativeSelect className="w-full" value={saved?.model ?? ''} {...problemProps(problem === 'model', problemId)} onChange={({ target: { value } }) =>
                  void save({ [provider]: value ? { model: value, effort: null } : null })}>
                  <option value="">{t.cliDefault[provider](models.find(({ isDefault }) => isDefault)?.name)}</option>
                  <ModelOptions selected={saved?.model ?? ''} codex={models} />
                </NativeSelect>
              </label>
              {saved && model && <EffortSelect model={model} value={saved.effort ?? ''} problemId={problemId}
                onChange={(value) => void save({ [provider]: { model: saved.model, effort: value || null } })} />}
              <ChoiceProblem id={problemId} problem={problem} />
            </>}
          </ProviderDefault>
        )
      })}
      <ProviderDefault name={ai.providers.openrouter} saved={defaults && (openRouter ? describe({ provider: 'openrouter', ...openRouter }) : t.openRouterDefault)}
        note={t.openRouterHint} hint={noKey ? ai.openRouterOutcomes.not_configured : undefined}
        error={openRouterStatus && !noKey && (openRouterStatus === 'error' ? t.error : openRouterStatus === 'timed_out' ? ai.listTimedOut
          : ai.openRouterOutcomes[openRouterStatus] ?? ai.outcomes[openRouterStatus])}
        load={<Button variant="secondary" loading={loadingOpenRouter} disabled={loadingOpenRouter} onClick={() => void loadOpenRouter()}>
          {loadingOpenRouter ? ai.loadingOpenRouter : ai.loadOpenRouter}
        </Button>}
        reset={<Button variant="ghost" disabled={!openRouter} onClick={() => void save({ openRouter: null })}>{t.resetOpenRouter}</Button>}>
        {defaults && openRouterModels && <>
          <label className="grid min-w-0 gap-1 text-label @md:col-span-full">{ai.model}
            <NativeSelect className="w-full" value={openRouter?.model ?? ''} {...problemProps(openRouterProblem === 'model', `${id}-openrouter`)} onChange={({ target: { value } }) =>
              void save({ openRouter: value ? { model: value } : null })}>
              <option value="">{t.openRouterDefault}</option>
              <ModelOptions selected={openRouter?.model ?? ''} openRouter={openRouterModels} />
            </NativeSelect>
          </label>
          <ChoiceProblem id={`${id}-openrouter`} problem={openRouterProblem} />
          <div className="@md:col-span-full"><ModelIdField models={openRouterModels} onPick={(model) => void save({ openRouter: { model } })} /></div>
        </>}
      </ProviderDefault>
      {defaults && <SectionModels defaults={defaults} lists={lists} onSave={(patch) => void save(patch)} />}
      <div aria-live="polite" className="empty:absolute">
        {message && <p role={message === 'saved' ? 'status' : 'alert'}
          className={cn('text-sm', message === 'saved' ? 'text-success' : 'text-danger')}>{t[message]}</p>}
      </div>
    </Card>
  )
}

function ProviderDefault({ name, note, saved, error, hint, load, reset, children }: {
  name: string; note?: string; saved?: string; error?: string | false; hint?: string; load: ReactNode; reset: ReactNode; children: ReactNode
}) {
  const { m } = useI18n()
  return (
    <div role="group" aria-label={name} className="grid min-w-0 grid-cols-1 gap-3 border-t pt-4">
      <div className="flex items-center gap-1">
        <h3 className="text-sm font-semibold">{name}</h3>
        {note && <InfoNote about={name}><p>{note}</p></InfoNote>}
      </div>
      {saved && <p className="text-sm break-words text-text-secondary">{m.aiDefaults.current}: <span className="text-text">{saved}</span></p>}
      <div className="grid grid-cols-1 gap-3 empty:hidden @md:grid-cols-2">{children}</div>
      <div className="flex flex-wrap gap-2">{load}{reset}</div>
      {hint && <p className="text-caption text-text-secondary">{hint}</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  )
}
