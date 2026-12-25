import { Check, CircleDashed, CircleX, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { useI18n } from '@/i18n'
import type { NicheAssessment, NicheDecision } from '../../../../shared/niche'

const CRITERIA = ['demand', 'saturation', 'differentiation', 'feasibility'] as const

/** An AI assessment, always labeled as a hypothesis. `compact` shows the ratings only. */
export function AssessmentView({ assessment, compact = false }: { assessment: NicheAssessment; compact?: boolean }) {
  const { m: { strategy: { assessment: t } } } = useI18n()
  const { provenance } = assessment
  return (
    <div className="grid gap-3 rounded-input border border-border bg-surface-raised p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge><Sparkles aria-hidden />{t.hypothesis}</Badge>
        <span className="text-caption text-text-secondary">{t.by(provenance.role, provenance.model)}</span>
      </div>
      {!compact && <p className="text-caption text-text-secondary">{t.hint}</p>}
      <dl className="grid gap-x-4 gap-y-2 @md:grid-cols-2">
        {CRITERIA.map((key) => (
          <div key={key} className="min-w-0">
            <dt className="text-label">{t.criteria[key]}: <span className="text-text-secondary">{t.ratings[assessment[key].rating]}</span></dt>
            {!compact && <dd className="text-caption break-words text-text-secondary">{assessment[key].note}</dd>}
          </div>
        ))}
      </dl>
      {!compact && <>
        <div>
          <p className="text-label">{t.risks}</p>
          {assessment.risks.length
            ? <ul className="list-disc pl-5 text-caption text-text-secondary">{assessment.risks.map((risk) => <li key={risk}>{risk}</li>)}</ul>
            : <p className="text-caption text-text-muted">{t.none}</p>}
        </div>
        <p className="text-caption"><span className="text-label">{t.cited}: </span>
          <span className="text-text-secondary">{assessment.citedCompetitors.join(', ') || t.none}</span></p>
      </>}
    </div>
  )
}

const decisionStyle = {
  undecided: { variant: 'neutral', icon: CircleDashed },
  go: { variant: 'approved', icon: Check },
  no_go: { variant: 'failed', icon: CircleX }
} as const

/** Go/no-go as a badge: tint, icon and label, never color alone. */
export function DecisionBadge({ decision }: { decision: NicheDecision }) {
  const { m } = useI18n()
  const { variant, icon: Icon } = decisionStyle[decision]
  return <Badge variant={variant}><Icon aria-hidden />{m.strategy.editor.decisions[decision]}</Badge>
}
