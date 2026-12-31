import { useId, useState } from 'react'
import { InfoNote } from '@/components/ui/info-note'
import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import {
  AI_SECTIONS, choiceProblem, cliModels, providerDefault, SECTION_PROVIDERS, sectionChoice, sectionSupports,
  type AiDefaults, type AiDefaultsPatch, type AiSection, type ModelLists, type SavedChoice
} from '../../../../shared/ai-defaults'
import { CLI_PROVIDERS } from '../../../../shared/ai-provider'
import { ChoiceProblem, EffortSelect, ModelIdField, ModelOptions, problemProps, useChoiceLabel } from './model-select'

/** The option that opens the ID field. It is not a choice yet. */
const TYPE_ID = 'openrouter:'

/** Select values carry the provider: every section lists more than one. */
function parseValue(value: string): SavedChoice | null {
  if (!value) return null
  const model = value.slice(value.indexOf(':') + 1)
  if (value.startsWith('openrouter:')) return { provider: 'openrouter', model }
  const provider = CLI_PROVIDERS.find((name) => value.startsWith(name + ':'))
  return provider ? { provider, model, effort: null } : null
}

/** One row per section (YIN-68). It uses the lists the card already loaded and never loads one itself. */
export function SectionModels({ defaults, lists, onSave }: {
  defaults: AiDefaults; lists: ModelLists; onSave: (patch: AiDefaultsPatch) => void
}) {
  const { m } = useI18n()
  const t = m.aiDefaults
  const { providers } = m.strategy.ai
  const describe = useChoiceLabel()
  const { codexModels, claudeModels, openRouterModels } = lists
  const id = useId()
  const [typing, setTyping] = useState<AiSection>()
  const names = { ...m.nav, troubleshooting: t.troubleshooting }
  return (
    <div className="grid grid-cols-1 gap-4 border-t pt-4">
      <div className="grid gap-1">
        <div className="flex items-center gap-1">
          <h3 className="text-sm font-semibold">{t.sectionsHeading}</h3>
          <InfoNote about={t.sectionsHeading}><p>{t.sectionsHint}</p></InfoNote>
        </div>
        {!codexModels && !claudeModels && <p className="text-caption text-text-secondary">{t.sectionsLoad}</p>}
      </div>
      {AI_SECTIONS.map((section) => {
        const saved = defaults.sections[section]
        const cli = saved && saved.provider !== 'openrouter' ? saved : null
        const cliModel = cli ? cliModels(lists, cli.provider)?.find(({ id }) => id === cli.model) : undefined
        const problem = saved && choiceProblem(saved, lists)
        const problemId = `${id}-${section}`
        const save = (choice: SavedChoice | null) => onSave({ sections: { [section]: choice } })
        return (
          <div key={section} role="group" aria-label={names[section]} className="grid grid-cols-1 gap-3 @md:grid-cols-2">
            <label className="grid min-w-0 content-start gap-1 text-label">{names[section]}
              <NativeSelect className="w-full" value={saved ? `${saved.provider}:${saved.model}` : ''} {...problemProps(problem === 'model', problemId)}
                onChange={({ target: { value } }) => {
                  setTyping(value === TYPE_ID ? section : undefined)
                  if (value !== TYPE_ID) save(parseValue(value))
                }}>
                <option value="">{t.useDefault(describe(providerDefault(defaults, SECTION_PROVIDERS[section][0])))}</option>
                {CLI_PROVIDERS.filter((provider) => sectionSupports(section, provider)).map((provider) => (
                  <optgroup key={provider} label={providers[provider]}>
                    <ModelOptions prefix={provider + ':'} selected={cli?.provider === provider ? cli.model : ''} codex={cliModels(lists, provider)} />
                  </optgroup>
                ))}
                {sectionSupports(section, 'openrouter') && <optgroup label={providers.openrouter}>
                  {openRouterModels && <option value={TYPE_ID}>{t.modelId.option}</option>}
                  <ModelOptions prefix="openrouter:" selected={saved?.provider === 'openrouter' ? saved.model : ''} openRouter={openRouterModels} />
                </optgroup>}
              </NativeSelect>
            </label>
            {cli && cliModel && <EffortSelect model={cliModel} value={cli.effort ?? ''} problemId={problemId}
              onChange={(effort) => save({ ...cli, effort: effort || null })} />}
            {openRouterModels && (typing === section || saved?.provider === 'openrouter') &&
              <ModelIdField models={openRouterModels} autoFocus={typing === section} onPick={(model) => save({ provider: 'openrouter', model })} />}
            <ChoiceProblem id={problemId} problem={problem} />
            <p className="text-caption break-words text-text-secondary @md:col-span-full">
              {t.current}: {describe(sectionChoice(defaults, section))}{section === 'strategy' && ` · ${t.strategyHint}`}
            </p>
          </div>
        )
      })}
    </div>
  )
}
