import { NativeSelect } from '@/components/ui/native-select'
import { useActivity } from '@/features/activity/activity'
import { busyKind } from '@/features/activity/runs'
import { useI18n } from '@/i18n'
import type { SavedChoice } from '../../../../shared/ai-defaults'
import { perMillion, type OpenRouterModel, type ProviderId, type ProviderRunStatus } from '../../../../shared/ai-provider'
import type { CodexModel } from '../../../../shared/content-fields'
import type { CliListStatus } from './use-cli-models'

/**
 * Options of a model select. A selected model without a listed option stays visible, marked once its list is loaded:
 * without its own option the browser would show another model as if it had been chosen.
 */
export function ModelOptions({ selected, codex, openRouter, prefix = '' }: {
  selected: string; codex?: CodexModel[]; openRouter?: OpenRouterModel[]; prefix?: string
}) {
  const { m } = useI18n()
  const t = m.strategy.ai
  const list = codex ?? openRouter
  return <>
    {selected && !list?.some(({ id }) => id === selected) &&
      <option value={prefix + selected} disabled={Boolean(list)}>{list ? m.aiDefaults.unavailable(selected) : selected}</option>}
    {codex?.map(({ id, name }) => <option key={id} value={prefix + id}>{name}</option>)}
    {openRouter?.map(({ id, name, promptPrice, completionPrice }) => {
      const input = perMillion(promptPrice)
      const output = perMillion(completionPrice)
      return <option key={id} value={prefix + id}>{input && output ? t.price(name, input, output) : t.priceUnknown(name)}</option>
    })}
  </>
}

/** Names the work that holds a busy provider, when the app follows it. */
export function useBusyText(): (status: string, provider: ProviderId | undefined) => string | undefined {
  const { m } = useI18n()
  const { runs } = useActivity()
  return (status, provider) => {
    const work = status === 'busy' && provider && busyKind(runs, provider)
    return work ? m.activity.busyWith(m.strategy.ai.providers[provider], m.activity.kinds[work]) : undefined
  }
}

/** Outcome of a call, with the wording of its provider. Only OpenRouter reports the statuses of a metered API. */
export function useCliStatus(): (status: CliListStatus | ProviderRunStatus, provider: ProviderId) => string {
  const { m } = useI18n()
  const busyText = useBusyText()
  const { statuses, claudeTurnStatuses } = m.agent
  const { outcomes, openRouterOutcomes } = m.strategy.ai
  const texts: Record<ProviderId, Partial<Record<string, string>>> = {
    codex: statuses, claude: { ...statuses, ...claudeTurnStatuses }, openrouter: { ...outcomes, ...openRouterOutcomes }
  }
  return (status, provider) => busyText(status, provider) ?? texts[provider][status] ?? statuses.error
}

/** A saved choice with its provider, so the billing path is always visible. Null is the Codex default. */
export function useChoiceLabel(): (choice: SavedChoice | null) => string {
  const { m } = useI18n()
  return (choice) => {
    if (!choice) return m.aiDefaults.cliDefault.codex()
    const effort = choice.provider !== 'openrouter' && choice.effort
    return [m.strategy.ai.providers[choice.provider], choice.model, effort && (m.studio.ai.efforts[effort] ?? effort)].filter(Boolean).join(' · ')
  }
}

/** Only the efforts the model supports. An unsupported one that is still selected stays visible, like a missing model. */
export function EffortSelect({ model, value, problemId, onChange, disabled }: {
  model: CodexModel; value: string; problemId: string; onChange: (effort: string) => void; disabled?: boolean
}) {
  const { m } = useI18n()
  const t = m.studio.ai
  const unsupported = Boolean(value) && !model.efforts.includes(value)
  const label = (effort: string): string => t.efforts[effort] ?? effort
  if (model.efforts.length <= 1 && !value) {
    return <p className="grid gap-1 text-label">{t.effort}<span className="text-caption text-text-muted">{t.effortUnavailable}</span></p>
  }
  return (
    <label className="grid gap-1 text-label">{t.effort}
      <NativeSelect value={value} disabled={disabled} {...problemProps(unsupported, problemId)} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t.effortDefault(model.defaultEffort === null ? undefined : label(model.defaultEffort))}</option>
        {unsupported && <option value={value} disabled>{m.aiDefaults.unavailable(label(value))}</option>}
        {model.efforts.map((effort) => <option key={effort} value={effort}>{label(effort)}</option>)}
      </NativeSelect>
    </label>
  )
}

/** Ties a select to the ChoiceProblem below it while it holds the value to change. */
export const problemProps = (invalid: boolean, problemId: string) => invalid ? { 'aria-invalid': true, 'aria-describedby': problemId } : {}

export function ChoiceProblem({ id, problem }: { id: string; problem: 'model' | 'effort' | null }) {
  const { m } = useI18n()
  return problem && <p id={id} role="status" className="text-sm text-warning @md:col-span-full">{m.aiDefaults.problems[problem]}</p>
}
