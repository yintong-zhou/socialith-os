import { Copy, Plus, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, controlClass } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { SettingsSectionId } from '@/features/settings/settings-page'
import type { Comparison } from '../../../../shared/competitors'
import { NICHE_LIMITS, type NicheAssessment, type NicheBrief, type NicheFormat } from '../../../../shared/niche'
import type { StudioWorkspace } from '../../../../shared/studio'
import { AiPanel } from './ai-panel'
import { CompareNiches } from './compare-niches'
import { isDirty, toDraft, toInput, type Draft } from './draft'
import { AssessmentView, DecisionBadge } from './niche-ui'

const MAX_NICHE = 200
const textareaClass = cn(controlClass, 'h-auto min-h-20 resize-y px-3 py-2')

function ClaudeCard({ onOpenAgent }: { onOpenAgent: () => void }) {
  const { m } = useI18n()
  const t = m.strategy.claude
  const [copy, setCopy] = useState<'copied' | 'copyFailed'>()
  return (
    <Card className="grid gap-3">
      <h2 className="text-section-title">{t.heading}</h2>
      <p className="text-sm text-text-secondary">{t.body}</p>
      <label className="grid gap-1 text-label">{t.prompt}
        <textarea readOnly className={cn(textareaClass, 'min-h-28')} value={t.promptText} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(t.promptText)
          .then(() => setCopy('copied'), () => setCopy('copyFailed'))}><Copy aria-hidden />{t.copy}</Button>
        <Button variant="ghost" onClick={onOpenAgent}>{t.openAgent}</Button>
        <span aria-live="polite" className={cn('text-caption', copy === 'copyFailed' ? 'text-danger' : 'text-text-secondary')}>{copy && t[copy]}</span>
      </div>
    </Card>
  )
}

/** Strategy page (YIN-51): the workspace's niche brief, AI suggestions, the pilot comparison and the Claude Code path. */
export function StrategyPage({ workspace, workspaces, onOpenSettings }: {
  workspace: StudioWorkspace; workspaces: StudioWorkspace[]; onOpenSettings: (section: SettingsSectionId) => void
}) {
  const workspaceId = workspace.id
  const { locale, m } = useI18n()
  const t = m.strategy
  const labels = t.editor
  const [brief, setBrief] = useState<NicheBrief | null>()
  const [comparisons, setComparisons] = useState<Comparison[]>([])
  const [draft, setDraft] = useState<Draft>(() => toDraft(null))
  const [pending, setPending] = useState<NicheAssessment>()
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<'saved' | 'saveError' | 'invalid' | 'applied'>()
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    void Promise.all([window.socialith.getNicheBrief(workspaceId), window.socialith.listComparisons(workspaceId)]).then(([value, items]) => {
      if (!active) return
      setBrief(value)
      setDraft(toDraft(value))
      setComparisons(items)
    }).catch(() => { if (active) setLoadError(true) })
    return () => { active = false }
  }, [workspaceId, attempt])

  // An attached assessment describes the content it came with: any later edit detaches it. "Apply whole proposal"
  // applies its fields first and attaches its assessment after, so it keeps the pair.
  const update = (fields: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...fields }))
    setPending(undefined)
    setMessage(undefined)
  }
  const setPillar = (index: number, value: string) => update({ pillars: draft.pillars.map((pillar, i) => i === index ? value : pillar) })
  const setFormat = (index: number, field: keyof NicheFormat, value: string) =>
    update({ formats: draft.formats.map((format, i) => i === index ? { ...format, [field]: value } : format) })

  async function save(event: FormEvent) {
    event.preventDefault()
    const input = toInput(draft, pending)
    if (!input) { setMessage('invalid'); return }
    setSaving(true)
    setMessage(undefined)
    try {
      const saved = await window.socialith.saveNicheBrief(workspaceId, input)
      // The saved brief can differ: the decision may reset and a changed brief without an assessment drops the old one.
      setBrief(saved)
      setDraft(toDraft(saved))
      setPending(undefined)
      setMessage('saved')
      setRefresh((value) => value + 1)
    } catch { setMessage('saveError') }
    finally { setSaving(false) }
  }

  const header = (
    <header className="grid gap-1">
      <h1 className="text-page-title">{m.nav.strategy}</h1>
      <p className="text-text-secondary">{t.intro}</p>
    </header>
  )
  if (brief === undefined) {
    return <section className="mx-auto grid max-w-5xl gap-5">{header}
      {loadError ? <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-danger">{t.loadError}</p>
        <Button variant="secondary" onClick={() => { setLoadError(false); setAttempt((value) => value + 1) }}>{t.retry}</Button>
      </div> : <p role="status">{t.loading}</p>}
    </section>
  }

  const dirty = isDirty(draft, brief)
  const field = (key: 'audience' | 'positioning' | 'voice') => (
    <label className="grid gap-1 text-label">{labels[key]}
      <textarea className={textareaClass} required maxLength={NICHE_LIMITS[key]} value={draft[key]} onChange={(event) => update({ [key]: event.target.value })} />
    </label>
  )
  return (
    <section className="mx-auto grid max-w-5xl gap-5">
      {header}
      <Card className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-section-title">{t.accounts.heading}</h2>
          <Button variant="ghost" onClick={() => onOpenSettings('workspaces')}>{t.accounts.manage}</Button>
        </div>
        <p className="text-text-secondary">{workspace.accounts.length ? t.accounts.body : t.accounts.empty}</p>
        {workspace.accounts.length > 0 && <ul className="divide-y">
          {workspace.accounts.map(({ id, handle, focus }) => (
            <li key={id} className="py-2 last:pb-0">
              <span className="break-all font-medium">@{handle}</span>
              <span className="block break-words text-text-secondary">{focus || t.accounts.noFocus}</span>
            </li>
          ))}
        </ul>}
      </Card>
      <Card className="grid min-w-0 gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-section-title">{labels.heading}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {brief ? <DecisionBadge decision={brief.decision} /> : <span className="text-caption text-text-secondary">{labels.notSaved}</span>}
            {dirty && <span className="text-caption text-warning">{labels.unsaved}</span>}
          </div>
        </div>
        <form className="grid gap-5" onSubmit={(event) => void save(event)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-label">{labels.niche}
              <Input required maxLength={MAX_NICHE} value={draft.niche} onChange={(event) => update({ niche: event.target.value })} />
            </label>
            <label className="grid min-w-0 gap-1 text-label">{labels.comparison}
              <NativeSelect className="w-full" value={draft.comparisonId} onChange={(event) => update({ comparisonId: event.target.value })}>
                <option value="">{labels.noComparison}</option>
                {comparisons.map(({ id, niche, createdAt, competitors }) => <option key={id} value={id}>
                  {labels.comparisonOption(niche, new Date(createdAt).toLocaleDateString(intlLocale[locale]), competitors.length)}
                </option>)}
              </NativeSelect>
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">{field('audience')}{field('positioning')}</div>
          {field('voice')}
          <fieldset className="grid gap-2">
            <legend className="text-label">{labels.pillars}</legend>
            <p className="text-caption text-text-secondary">{labels.pillarsHint}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {draft.pillars.map((pillar, index) => (
                <div key={index} className="flex items-center gap-1">
                  <Input aria-label={labels.pillar(index + 1)} maxLength={NICHE_LIMITS.pillar} value={pillar}
                    required={index < 3} onChange={(event) => setPillar(index, event.target.value)} />
                  <Button variant="icon" disabled={draft.pillars.length <= 3} aria-label={labels.removePillar(index + 1)} title={labels.removePillar(index + 1)}
                    onClick={() => update({ pillars: draft.pillars.filter((_, i) => i !== index) })}><X aria-hidden /></Button>
                </div>
              ))}
            </div>
            {draft.pillars.length < 6 && <Button variant="ghost" className="-ml-2 justify-self-start px-2"
              onClick={() => update({ pillars: [...draft.pillars, ''] })}><Plus aria-hidden />{labels.addPillar}</Button>}
          </fieldset>
          <fieldset className="grid gap-2">
            <legend className="text-label">{labels.formats}</legend>
            <p className="text-caption text-text-secondary">{labels.formatsHint}</p>
            <ol className="grid gap-3">
              {draft.formats.map((format, index) => (
                <li key={index} className="grid items-end gap-2 rounded-input border border-border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)_auto]">
                  <label className="grid gap-1 text-caption text-text-secondary">{labels.format(index + 1)} · {labels.formatName}
                    <Input required={index < 3} maxLength={NICHE_LIMITS.formatName} value={format.name} onChange={(event) => setFormat(index, 'name', event.target.value)} />
                  </label>
                  <label className="grid gap-1 text-caption text-text-secondary">{labels.formatDescription}
                    <Input required={index < 3} maxLength={NICHE_LIMITS.formatDescription} value={format.description} onChange={(event) => setFormat(index, 'description', event.target.value)} />
                  </label>
                  <label className="grid gap-1 text-caption text-text-secondary">{labels.cadence}
                    <Input required={index < 3} maxLength={NICHE_LIMITS.cadence} value={format.cadence} onChange={(event) => setFormat(index, 'cadence', event.target.value)} />
                  </label>
                  <Button variant="icon" disabled={draft.formats.length <= 3} aria-label={labels.removeFormat(index + 1)} title={labels.removeFormat(index + 1)}
                    onClick={() => update({ formats: draft.formats.filter((_, i) => i !== index) })}><X aria-hidden /></Button>
                </li>
              ))}
            </ol>
            {draft.formats.length < 5 && <Button variant="ghost" className="-ml-2 justify-self-start px-2"
              onClick={() => update({ formats: [...draft.formats, { name: '', description: '', cadence: '' }] })}><Plus aria-hidden />{labels.addFormat}</Button>}
          </fieldset>
          {brief?.assessment && !pending && (
            <details>
              <summary className="cursor-pointer text-label">{labels.storedAssessment}</summary>
              <div className="mt-2"><AssessmentView assessment={brief.assessment} /></div>
            </details>
          )}
          <div className="grid gap-2 border-t pt-4">
            {brief && brief.decision !== 'undecided' && <p className="text-sm text-text-secondary">{labels.resetWarning}</p>}
            {dirty && brief?.assessment && !pending && <p className="text-sm text-warning">{labels.assessmentDropped}</p>}
            {pending && <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm">{labels.pendingAssessment(pending.provenance.model)}</p>
              <Button variant="ghost" className="h-8 px-2" onClick={() => setPending(undefined)}>{labels.keepAssessment}</Button>
            </div>}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" loading={saving} disabled={saving}>{saving ? labels.saving : labels.save}</Button>
              <span aria-live="polite">
                {message && <span role={message === 'saved' || message === 'applied' ? 'status' : 'alert'}
                  className={cn('text-sm', message === 'saved' ? 'text-success' : message === 'applied' ? 'text-text-secondary' : 'text-danger')}>
                  {message === 'applied' ? t.ai.applied : labels[message]}
                </span>}
              </span>
            </div>
          </div>
        </form>
      </Card>
      <AiPanel workspaceId={workspaceId} draft={draft} onOpenAgent={() => onOpenSettings('ai')}
        onApply={(fields) => { update(fields); setMessage('applied') }}
        onUseAssessment={(assessment) => { setPending(assessment); setMessage('applied') }} />
      <CompareNiches workspaces={workspaces} workspaceId={workspaceId} refresh={refresh}
        onDecided={(id, saved) => { if (id === workspaceId) setBrief(saved) }} />
      <ClaudeCard onOpenAgent={() => onOpenSettings('mcp')} />
    </section>
  )
}
