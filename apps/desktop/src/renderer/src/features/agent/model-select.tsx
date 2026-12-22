import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import { perMillion, type OpenRouterModel } from '../../../../shared/ai-provider'
import type { CodexModel } from '../../../../shared/content-fields'

/**
 * Options of a model select. A selected model the loaded list does not offer stays visible and marked:
 * without its own option the browser would show another model as if it had been chosen.
 */
export function ModelOptions({ selected, codex, openRouter }: { selected: string; codex?: CodexModel[]; openRouter?: OpenRouterModel[] }) {
  const { m } = useI18n()
  const t = m.strategy.ai
  const list = codex ?? openRouter
  return <>
    {selected && list && !list.some(({ id }) => id === selected) && <option value={selected} disabled>{m.aiDefaults.unavailable(selected)}</option>}
    {codex?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    {openRouter?.map(({ id, name, promptPrice, completionPrice }) => {
      const input = perMillion(promptPrice)
      const output = perMillion(completionPrice)
      return <option key={id} value={id}>{input && output ? t.price(name, input, output) : t.priceUnknown(name)}</option>
    })}
  </>
}

/** Only the efforts the model supports. An unsupported one that is still selected stays visible, like a missing model. */
export function EffortSelect({ model, value, onChange, disabled }: {
  model: CodexModel; value: string; onChange: (effort: string) => void; disabled?: boolean
}) {
  const { m } = useI18n()
  const t = m.studio.ai
  const label = (effort: string): string => t.efforts[effort] ?? effort
  if (model.efforts.length <= 1 && !value) {
    return <p className="grid gap-1 text-label">{t.effort}<span className="text-caption text-text-muted">{t.effortUnavailable}</span></p>
  }
  return (
    <label className="grid gap-1 text-label">{t.effort}
      <NativeSelect value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t.effortDefault(label(model.defaultEffort))}</option>
        {value && !model.efforts.includes(value) && <option value={value} disabled>{m.aiDefaults.unavailable(label(value))}</option>}
        {model.efforts.map((effort) => <option key={effort} value={effort}>{label(effort)}</option>)}
      </NativeSelect>
    </label>
  )
}

export function ChoiceProblem({ problem }: { problem: 'model' | 'effort' | null }) {
  const { m } = useI18n()
  return problem && <p role="status" className="text-sm text-warning sm:col-span-full">{m.aiDefaults.problems[problem]}</p>
}
