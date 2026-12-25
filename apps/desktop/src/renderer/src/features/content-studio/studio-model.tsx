import { useRef, useState } from 'react'
import { usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { useCliStatus } from '@/features/agent/model-select'
import { useCliModels } from '@/features/agent/use-cli-models'
import { ProviderPicker } from '@/features/strategy/ai-panel'
import { toChoice, type Pick, type Sources } from '@/features/strategy/pick'
import { useI18n } from '@/i18n'
import { SECTION_PROVIDERS, sectionChoice, type AiDefaults } from '../../../../shared/ai-defaults'
import { CLI_PROVIDERS } from '../../../../shared/ai-provider'

/**
 * The Content Studio model for one run: it follows the choice saved in Settings until the operator picks another one.
 * `prepare` loads what the panel needs along with the saved choice, and fails with it.
 */
export function useStudioModel(workspaceId: string, prepare?: () => Promise<void>) {
  const clis = { codex: useCliModels('codex', workspaceId), claude: useCliModels('claude', workspaceId) }
  const [defaults, setDefaults] = useState<AiDefaults>()
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState<Pick>()
  const opened = useRef(false)

  async function open(): Promise<void> {
    if (opened.current) return
    opened.current = true
    setFailed(false)
    // The saved choice comes first: a list must not appear with another provider or model selected.
    try {
      const [saved] = await Promise.all([window.socialith.readAiDefaults(), prepare?.()])
      setDefaults(saved)
    } catch { setFailed(true); opened.current = false; return }
    for (const provider of CLI_PROVIDERS) void clis[provider].load()
  }

  usePageShown(() => {
    if (opened.current) void Promise.all([window.socialith.readAiDefaults(), prepare?.()]).then(([saved]) => setDefaults(saved)).catch(() => {})
  })

  const sources: Sources = {
    codexModels: clis.codex.models, claudeModels: clis.claude.models,
    saved: (provider) => defaults ? sectionChoice(defaults, 'contentStudio', provider) : null
  }
  const pick = picked ?? { provider: (defaults && sectionChoice(defaults, 'contentStudio')?.provider) ?? 'codex', model: '', effort: '' }
  const choice = toChoice(pick, sources)
  return {
    clis, sources, pick, setPicked, failed, open, ready: defaults !== undefined,
    loaded: CLI_PROVIDERS.some((provider) => clis[provider].models),
    /** Null until a listed model is selected. Content Studio never runs on a metered provider. */
    choice: defaults && choice?.provider !== 'openrouter' ? choice : null
  }
}

/** The state of the two model lists and, once one is loaded, the picker. Its parts are items of the parent's grid. */
export function StudioModel({ model, busy }: { model: ReturnType<typeof useStudioModel>; busy: boolean }) {
  const { m } = useI18n()
  const t = m.studio.ai
  const ai = m.strategy.ai
  const cliStatus = useCliStatus()
  const { clis, pick, failed, ready, open } = model
  return <>
    <div aria-live="polite" className="grid gap-2 empty:hidden">
      {failed && <p role="alert" className="text-sm text-danger">{m.agent.statuses.error}</p>}
      {CLI_PROVIDERS.map((provider) => {
        const { loading, status } = clis[provider]
        if (loading) return <p key={provider} role="status" className="text-caption">{ai.loadingCli[provider]}</p>
        return status && <p key={provider} className={provider === pick.provider ? 'text-sm text-danger' : 'text-sm text-text-secondary'}>
          {ai.providers[provider]}: {status === 'timed_out' ? ai.listTimedOut : cliStatus(status, provider)}
        </p>
      })}
    </div>
    <div className="flex flex-wrap gap-2 empty:hidden">
      {failed && <Button variant="secondary" onClick={() => void open()}>{t.reloadModels}</Button>}
      {ready && CLI_PROVIDERS.map((provider) => !clis[provider].models && !clis[provider].loading &&
        <Button key={provider} variant="secondary" disabled={busy} onClick={() => void clis[provider].load()}>{ai.loadCli[provider]}</Button>)}
    </div>
    {model.loaded && <ProviderPicker label={t.model} value={pick} onChange={model.setPicked} providers={SECTION_PROVIDERS.contentStudio}
      sources={model.sources} disabled={busy} />}
  </>
}
