import { cva, type VariantProps } from 'class-variance-authority'
import { Check, CircleAlert, CircleX, Clock, MessageSquareWarning, PencilLine, type LucideIcon } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

// Brand guide §4.1: tint 8%/25% in light, 12%/30% in dark, derived from the status token.
// Classes stay literal so Tailwind can see them.
const badgeVariants = cva(
  'inline-flex h-6 max-w-full items-center gap-1.5 rounded-input border px-2 text-caption font-medium whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        neutral: 'border-border bg-surface-raised text-text-secondary',
        draft: 'border-border bg-surface-raised text-text-secondary',
        changesRequested: 'border-warning/25 bg-warning/8 text-warning dark:border-warning/30 dark:bg-warning/12',
        inReview: 'border-warning/25 bg-warning/8 text-warning dark:border-warning/30 dark:bg-warning/12',
        approved: 'border-success/25 bg-success/8 text-success dark:border-success/30 dark:bg-success/12',
        scheduled: 'border-info/25 bg-info/8 text-info dark:border-info/30 dark:bg-info/12',
        published: 'border-success/25 bg-success/8 text-success dark:border-success/30 dark:bg-success/12',
        failed: 'border-danger/25 bg-danger/8 text-danger dark:border-danger/30 dark:bg-danger/12'
      }
    },
    defaultVariants: { variant: 'neutral' }
  }
)

export type Status = 'draft' | 'changesRequested' | 'inReview' | 'approved' | 'scheduled' | 'published' | 'failed'

export const statusIcons: Record<Status, LucideIcon> = {
  draft: PencilLine,
  changesRequested: MessageSquareWarning,
  inReview: CircleAlert,
  approved: Check,
  scheduled: Clock,
  published: Check,
  failed: CircleX
}

export function Badge({
  className,
  variant,
  ...props
}: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}

/** Status badge: semantic tint + icon + explicit label, never color alone. In a thin space the label is cut and the tooltip has all of it. */
export function StatusBadge({ status, label }: { status: Status; label: string }) {
  const Icon = statusIcons[status]
  return (
    <Badge variant={status} data-tooltip={label}>
      <Icon aria-hidden />
      <span className="truncate">{label}</span>
    </Badge>
  )
}
