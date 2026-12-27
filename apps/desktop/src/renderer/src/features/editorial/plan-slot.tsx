import { CalendarPlus, Check, ClockAlert } from 'lucide-react'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { intlLocale, useI18n } from '@/i18n'
import type { EditorialEntry, PostState } from '../../../../shared/editorial'
import type { PlanSlot } from '../../../../shared/plan'

/** The state of a post, or of a slot: empty without a draft, never an approval. */
export function StateBadge({ state }: { state: PostState | 'empty' }) {
  const { m } = useI18n()
  if (state !== 'empty') return <StatusBadge status={state} label={m.status[state]} />
  return <Badge data-tooltip={m.plan.empty}><CalendarPlus aria-hidden /><span>{m.plan.empty}</span></Badge>
}

/** Beside the state, not instead of it: an overdue post is still approved. */
export function OverdueMark() {
  const { m } = useI18n()
  return (
    <span className="flex min-w-0 items-start gap-1 text-caption text-danger">
      <ClockAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" /><span className="min-w-0 break-words">{m.editorial.overdue}</span>
    </span>
  )
}

/** An edited post is a draft again: this says that an earlier version already went out, so it is not published twice by mistake. */
export function PublishedBefore({ value }: { value: EditorialEntry['publishedBefore'] }) {
  const { locale, m } = useI18n()
  if (!value) return null
  const date = new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'medium', timeZone: value.timeZone }).format(value.at)
  return (
    <span className="flex min-w-0 items-start gap-1 text-caption text-success">
      <Check aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <span className="min-w-0 break-words">{m.editorial.publishedBefore(value.revision, date)}</span>
    </span>
  )
}

export function SlotSummary({ slot }: { slot: Pick<PlanSlot, 'pillar' | 'recurringFormat' | 'postType'> }) {
  const { m } = useI18n()
  return [slot.pillar, slot.recurringFormat, m.studio.formats[slot.postType]].filter(Boolean).join(' · ')
}
