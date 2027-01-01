import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { useI18n } from '@/i18n'
import type { NicheBrief } from '../../../../shared/niche'
import { BriefView } from './brief-view'
import { AssessmentView, DecisionBadge } from './niche-ui'

/** The saved strategy and the way forward. */
export function BriefSummary({ brief, saved, focused, onEdit, onOpenIdeas }: {
  brief: NicheBrief
  /** Just saved. */
  saved: boolean
  focused: boolean; onEdit: () => void; onOpenIdeas: () => void
}) {
  const { m } = useI18n()
  const labels = m.strategy.editor
  const t = m.notes.strategy.summary
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (focused) heading.current?.focus() }, [focused])
  const noGo = brief.decision === 'no_go'
  return (
    <Card className="grid min-w-0 grid-cols-1 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="text-section-title outline-none">{labels.heading}</h2>
        {/* Without a second workspace there is nothing to decide. */}
        {brief.decision !== 'undecided' && <div className="flex items-center gap-1">
          <DecisionBadge decision={brief.decision} />
          <InfoNote about={labels.decision}><p>{m.notes.strategy.decision}</p><p>{t.decide}</p></InfoNote>
        </div>}
      </div>
      {noGo && <p className="text-sm text-warning">{t.noGo}</p>}
      <BriefView brief={brief} />
      {brief.assessment && <details>
        <summary className="cursor-pointer text-label">{labels.storedAssessment}</summary>
        <div className="mt-2"><AssessmentView assessment={brief.assessment} /></div>
      </details>}
      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        <Button variant={noGo ? 'secondary' : 'primary'} onClick={onOpenIdeas}>{t.ideas}</Button>
        <Button variant={noGo ? 'primary' : 'secondary'} onClick={onEdit}>{t.edit}</Button>
        <span aria-live="polite">{saved && <span role="status" className="text-sm text-success">{labels.saved}</span>}</span>
      </div>
    </Card>
  )
}
