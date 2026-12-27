import { useRef, useState } from 'react'
import { usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { useCliStatus } from '@/features/agent/model-select'
import { useCliModels } from '@/features/agent/use-cli-models'
import { useOpenRouterModels } from '@/features/agent/use-openrouter-models'
import { ProviderPicker } from '@/features/strategy/ai-panel'
import { toChoice, type Pick, type Sources } from '@/features/strategy/pick'
import { useI18n } from '@/i18n'
import { SECTION_PROVIDERS, sectionChoice, type AiDefaults } from '../../../../shared/ai-defaults'
import type { RunCost } from '../../../../shared/ai-provider'

/**
 * The Content Studio model for one run: it follows the choice saved in Settings until the operator picks another one.
 * `prepare` loads what the panel needs along with the saved choice, and fails with it.
 */
export function useStudioModel(workspaceId: string, prepare?: () => Promise<void>) {
  const lists = { codex: useCliModels('codex', workspaceId), claude: useCliModels('claude', workspaceId), openrouter: useOpenRouterModels() }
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
    for (const { load } of Object.values(lists)) void load()
  }

  usePageShown(() => {
    if (!opened.current) return
    void Promise.all([window.socialith.readAiDefaults(), prepare?.()]).then(([saved]) => setDefaults(saved)).catch(() => {})
    // The key may have been added in Settings meanwhile. Without the saved choice, `open` is still about to load the lists.
    if (defaults && !lists.openrouter.models) void lists.openrouter.load()
  })

  const sources: Sources = {
    codexModels: lists.codex.models, claudeModels: lists.claude.models, openRouterModels: lists.openrouter.models,
    saved: (provider) => defaults ? sectionChoice(defaults, 'contentStudio', provider) : null
  }
  // Codex stays the fallback: only the operator, here or in Settings, chooses the paid provider.
  const pick = picked ?? { provider: (defaults && sectionChoice(defaults, 'contentStudio')?.provider) ?? 'codex', model: '', effort: '' }
  return {
    lists, sources, pick, setPicked, failed, open, ready: defaults !== undefined,
    loaded: Object.values(lists).some(({ models }) => models),
    /** Null until a listed model is selected. Main confirms each paid OpenRouter run itself. */
    choice: defaults ? toChoice(pick, sources) : null
  }
}

/** What OpenRouter reported for the last run. Nothing without a paid request, and a missing cost is never shown as zero. */
export function ReportedCost({ costUsd }: RunCost) {
  const { cost, costUnavailable } = useI18n().m.strategy.ai
  return costUsd !== undefined && <p role="status" className="text-caption text-text-secondary">{costUsd === null ? costUnavailable : cost(costUsd)}</p>
}

/** The state of the model lists and, once one is loaded, the picker. Its parts are items of the parent's grid. */
export function StudioModel({ model, busy }: { model: ReturnType<typeof useStudioModel>; busy: boolean }) {
  const { m } = useI18n()
  const t = m.studio.ai
  const ai = m.strategy.ai
  const cliStatus = useCliStatus()
  const { lists, pick, failed, ready, open } = model
  const loadingText = { ...ai.loadingCli, openrouter: ai.loadingOpenRouter }
  const loadText = { ...ai.loadCli, openrouter: ai.loadOpenRouter }
  // OpenRouter is optional: a missing key is not an error, and nothing to load again, until it is the selected provider.
  const providers = SECTION_PROVIDERS.contentStudio.filter((provider) =>
    provider !== 'openrouter' || provider === pick.provider || lists[provider].status !== 'not_configured')
  return <>
    <div aria-live="polite" className="grid gap-2 empty:hidden">
      {failed && <p role="alert" className="text-sm text-danger">{m.agent.statuses.error}</p>}
      {providers.map((provider) => {
        const { loading, status } = lists[provider]
        if (loading) return <p key={provider} role="status" className="text-caption">{loadingText[provider]}</p>
        return status && <p key={provider} className={provider === pick.provider ? 'text-sm text-danger' : 'text-sm text-text-secondary'}>
          {ai.providers[provider]}: {status === 'timed_out' ? ai.listTimedOut : cliStatus(status, provider)}
        </p>
      })}
    </div>
    <div className="flex flex-wrap gap-2 empty:hidden">
      {failed && <Button variant="secondary" onClick={() => void open()}>{t.reloadModels}</Button>}
      {ready && providers.map((provider) => !lists[provider].models && !lists[provider].loading &&
        <Button key={provider} variant="secondary" disabled={busy} onClick={() => void lists[provider].load()}>{loadText[provider]}</Button>)}
    </div>
    {model.loaded && <ProviderPicker label={t.model} value={pick} onChange={model.setPicked} providers={SECTION_PROVIDERS.contentStudio}
      sources={model.sources} disabled={busy} />}
    {pick.provider === 'openrouter' && <p role="status" className="text-sm text-text-secondary">{ai.billing}</p>}
  </>
}
