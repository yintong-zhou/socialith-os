import { ArrowLeft, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, controlClass } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { Comparison } from '../../../../shared/competitors'
import { NICHE_LIMITS, type NicheAssessment, type NicheBrief, type NicheFormat } from '../../../../shared/niche'
import { TermNote } from './brief-view'
import type { Draft } from './draft'
import { AssessmentView, DecisionBadge } from './niche-ui'

export const MAX_NICHE = 200

/** The strategy by hand. The page owns the draft, so closing this loses nothing. */
export function BriefEditor({ brief, draft, dirty, pending, comparisons, saving, message, focused, onChange, onDropAssessment, onSave, onBack }: {
  brief: NicheBrief | null; draft: Draft; dirty: boolean
  /** An AI assessment that the next save stores. */
  pending: NicheAssessment | undefined
  comparisons: Comparison[]; saving: boolean; message: 'saveError' | 'invalid' | 'applied' | 'replaces' | undefined; focused: boolean
  onChange: (fields: Partial<Draft>) => void; onDropAssessment: () => void; onSave: () => void; onBack: () => void
}) {
  const { locale, m } = useI18n()
  const t = m.notes.strategy.editor
  const labels = m.strategy.editor
  /** Kept pages of other workspaces show the same fields. */
  const id = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (focused) heading.current?.focus() }, [focused])
  const setPillar = (index: number, value: string) => onChange({ pillars: draft.pillars.map((pillar, i) => i === index ? value : pillar) })
  const setFormat = (index: number, field: keyof NicheFormat, value: string) =>
    onChange({ formats: draft.formats.map((format, i) => i === index ? { ...format, [field]: value } : format) })

  const field = (key: 'niche' | 'audience' | 'positioning' | 'voice') => (
    <div className="grid content-start gap-1">
      <div className="flex items-center gap-1"><label htmlFor={`${id}-${key}`} className="text-label">{labels[key]}</label><TermNote term={key} /></div>
      {key === 'niche'
        ? <Input id={`${id}-${key}`} required maxLength={MAX_NICHE} value={draft.niche} onChange={(event) => onChange({ niche: event.target.value })} />
        : <textarea id={`${id}-${key}`} className={cn(controlClass, 'h-auto min-h-20 resize-y px-3 py-2')} required maxLength={NICHE_LIMITS[key]}
          value={draft[key]} onChange={(event) => onChange({ [key]: event.target.value })} />}
    </div>
  )
  return (
    <Card className="grid min-w-0 grid-cols-1 gap-5">
      <div className="grid justify-items-start gap-2">
        <Button variant="ghost" className="-ml-2 min-h-8 px-2" onClick={onBack}><ArrowLeft aria-hidden />{brief ? t.toSummary : t.toGuide}</Button>
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <h2 ref={heading} tabIndex={-1} className="text-section-title outline-none">{labels.heading}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {!brief ? <span className="text-caption text-text-secondary">{labels.notSaved}</span> : brief.decision !== 'undecided' && <DecisionBadge decision={brief.decision} />}
            {dirty && <span className="text-caption text-warning">{labels.unsaved}</span>}
          </div>
        </div>
      </div>
      <form className="grid gap-6" onSubmit={(event: FormEvent) => { event.preventDefault(); onSave() }}>
        <section aria-labelledby={`${id}-who`} className="grid gap-4">
          <h3 id={`${id}-who`} className="text-card-title">{t.who}</h3>
          {field('niche')}
          <div className="grid gap-4 @md:grid-cols-2">{field('audience')}{field('positioning')}</div>
          {field('voice')}
        </section>
        <section aria-labelledby={`${id}-what`} className="grid gap-4">
          <h3 id={`${id}-what`} className="text-card-title">{t.what}</h3>
          <div role="group" aria-labelledby={`${id}-pillars`} className="grid gap-2">
            <div className="flex items-center gap-1"><h4 id={`${id}-pillars`} className="text-label">{labels.pillars}</h4><TermNote term="pillars" /></div>
            <p className="text-caption text-text-secondary">{labels.pillarsHint}</p>
            <div className="grid gap-2 @md:grid-cols-2">
              {draft.pillars.map((pillar, index) => (
                <div key={index} className="flex items-center gap-1">
                  <Input aria-label={labels.pillar(index + 1)} maxLength={NICHE_LIMITS.pillar} value={pillar}
                    required={index < 3} onChange={(event) => setPillar(index, event.target.value)} />
                  <Button variant="icon" disabled={draft.pillars.length <= 3} aria-label={labels.removePillar(index + 1)} title={labels.removePillar(index + 1)}
                    onClick={() => onChange({ pillars: draft.pillars.filter((_, i) => i !== index) })}><X aria-hidden /></Button>
                </div>
              ))}
            </div>
            {draft.pillars.length < 6 && <Button variant="ghost" className="-ml-2 justify-self-start px-2"
              onClick={() => onChange({ pillars: [...draft.pillars, ''] })}><Plus aria-hidden />{labels.addPillar}</Button>}
          </div>
          <div role="group" aria-labelledby={`${id}-formats`} className="grid gap-2">
            <div className="flex items-center gap-1"><h4 id={`${id}-formats`} className="text-label">{labels.formats}</h4><TermNote term="formats" /></div>
            <p className="text-caption text-text-secondary">{labels.formatsHint}</p>
            <ol className="grid gap-3">
              {draft.formats.map((format, index) => (
                <li key={index} className="grid items-end gap-2 rounded-input border border-border p-3 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)_auto]">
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
                    onClick={() => onChange({ formats: draft.formats.filter((_, i) => i !== index) })}><X aria-hidden /></Button>
                </li>
              ))}
            </ol>
            {draft.formats.length < 5 && <Button variant="ghost" className="-ml-2 justify-self-start px-2"
              onClick={() => onChange({ formats: [...draft.formats, { name: '', description: '', cadence: '' }] })}><Plus aria-hidden />{labels.addFormat}</Button>}
          </div>
        </section>
        <details>
          <summary className="cursor-pointer text-label">{m.notes.strategy.advanced}</summary>
          <div className="mt-3 grid gap-4">
            <div className="grid min-w-0 gap-1">
              <div className="flex items-center gap-1"><label htmlFor={`${id}-comparison`} className="text-label">{labels.comparison}</label><TermNote term="comparison" /></div>
              <NativeSelect id={`${id}-comparison`} className="w-full" value={draft.comparisonId} onChange={(event) => onChange({ comparisonId: event.target.value })}>
                <option value="">{labels.noComparison}</option>
                {comparisons.map((item) => <option key={item.id} value={item.id}>
                  {labels.comparisonOption(item.niche, new Date(item.createdAt).toLocaleDateString(intlLocale[locale]), item.competitors.length)}
                </option>)}
              </NativeSelect>
            </div>
            {brief?.assessment && !pending && <div className="grid gap-2">
              <h4 className="text-label">{labels.storedAssessment}</h4>
              <AssessmentView assessment={brief.assessment} />
            </div>}
          </div>
        </details>
        <div className="grid gap-2 border-t pt-4">
          {brief && brief.decision !== 'undecided' && <p className="text-sm text-text-secondary">{labels.resetWarning}</p>}
          {dirty && brief?.assessment && !pending && <p className="text-sm text-warning">{labels.assessmentDropped}</p>}
          {pending && <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm">{labels.pendingAssessment(pending.provenance.model)}</p>
            <Button variant="ghost" className="min-h-8 px-2" onClick={onDropAssessment}>{labels.keepAssessment}</Button>
          </div>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={saving} disabled={saving}>{saving ? labels.saving : labels.save}</Button>
            <span aria-live="polite">
              {message && <span role={message === 'applied' ? 'status' : 'alert'} className={cn('text-sm', message === 'applied' ? 'text-text-secondary' : 'text-danger')}>
                {message === 'applied' ? m.strategy.ai.applied : labels[message]}
              </span>}
            </span>
          </div>
        </div>
      </form>
    </Card>
  )
}
