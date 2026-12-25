import { CalendarPlus } from 'lucide-react'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { useI18n } from '@/i18n'
import type { PlanSlot } from '../../../../shared/plan'

/** Never an approval status: a slot is empty, or its draft is still a draft. */
export function SlotBadge({ slot }: { slot: PlanSlot }) {
  const { m } = useI18n()
  if (slot.draftId) return <StatusBadge status="draft" label={m.status.draft} />
  return <Badge data-tooltip={m.plan.empty}><CalendarPlus aria-hidden /><span>{m.plan.empty}</span></Badge>
}

export function SlotSummary({ slot }: { slot: Pick<PlanSlot, 'pillar' | 'recurringFormat' | 'postType'> }) {
  const { m } = useI18n()
  return <>{slot.pillar} · {slot.recurringFormat} · {m.studio.formats[slot.postType]}</>
}
