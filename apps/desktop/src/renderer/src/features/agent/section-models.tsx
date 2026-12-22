import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import {
  AI_SECTIONS, choiceProblem, providerDefault, SECTION_PROVIDERS, sectionChoice, sectionSupports,
  type AiDefaults, type AiDefaultsPatch, type ModelLists, type SavedChoice
} from '../../../../shared/ai-defaults'
import { ChoiceProblem, EffortSelect, ModelOptions, useChoiceLabel } from './model-select'

/** Select values carry the provider: Strategy lists both. */
function parseValue(value: string): SavedChoice | null {
  if (!value) return null
  const model = value.slice(value.indexOf(':') + 1)
  return value.startsWith('openrouter:') ? { provider: 'openrouter', model } : { provider: 'codex', model, effort: null }
}

/** One row per section (YIN-68). It uses the lists the card already loaded and never loads one itself. */
export function SectionModels({ defaults, lists, onSave }: {
  defaults: AiDefaults; lists: ModelLists; onSave: (patch: AiDefaultsPatch) => void
}) {
  const { m } = useI18n()
  const t = m.aiDefaults
  const { providers } = m.strategy.ai
  const describe = useChoiceLabel()
  const { codexModels, openRouterModels } = lists
  return (
    <div className="grid gap-4 border-t pt-4">
      <div className="grid gap-1">
        <h3 className="text-sm font-semibold">{t.sectionsHeading}</h3>
        <p className="text-sm text-text-secondary">{t.sectionsHint}</p>
        {!codexModels && !openRouterModels && <p className="text-caption text-text-secondary">{t.sectionsLoad}</p>}
      </div>
      {AI_SECTIONS.map((section) => {
        const saved = defaults.sections[section]
        const codex = saved?.provider === 'codex' ? saved : null
        const codexModel = codex ? codexModels?.find(({ id }) => id === codex.model) : undefined
        const save = (choice: SavedChoice | null) => onSave({ sections: { [section]: choice } })
        return (
          <div key={section} role="group" aria-label={m.nav[section]} className="grid gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 content-start gap-1 text-label">{m.nav[section]}
              <NativeSelect className="w-full" value={saved ? `${saved.provider}:${saved.model}` : ''}
                onChange={(event) => save(parseValue(event.target.value))}>
                <option value="">{t.useDefault(describe(providerDefault(defaults, SECTION_PROVIDERS[section][0])))}</option>
                <optgroup label={providers.codex}><ModelOptions prefix="codex:" selected={codex?.model ?? ''} codex={codexModels} /></optgroup>
                {sectionSupports(section, 'openrouter') && <optgroup label={providers.openrouter}>
                  <ModelOptions prefix="openrouter:" selected={saved?.provider === 'openrouter' ? saved.model : ''} openRouter={openRouterModels} />
                </optgroup>}
              </NativeSelect>
            </label>
            {codex && codexModel && <EffortSelect model={codexModel} value={codex.effort ?? ''}
              onChange={(effort) => save({ ...codex, effort: effort || null })} />}
            <ChoiceProblem problem={saved && choiceProblem(saved, lists)} />
            <p className="text-caption break-words text-text-secondary sm:col-span-full">
              {t.current}: {describe(sectionChoice(defaults, section))}{section === 'strategy' && ` · ${t.strategyHint}`}
            </p>
          </div>
        )
      })}
    </div>
  )
}
