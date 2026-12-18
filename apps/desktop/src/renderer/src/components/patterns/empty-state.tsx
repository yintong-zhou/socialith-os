import { ArrowLeft, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'

type EmptyStateProps = { icon: LucideIcon; title: string; body: string; action: string; onAction: () => void }

/** Brand guide §8.1: icon, title, one sentence, primary action. */
export function EmptyState({ icon: Icon, title, body, action, onAction }: EmptyStateProps) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-start gap-4 rounded-card border bg-surface p-8">
      <span className="grid size-10 place-items-center rounded-button border bg-surface-raised text-text-secondary">
        <Icon aria-hidden className="size-5" />
      </span>
      <div>
        <h1 className="text-section-title">{title}</h1>
        <p className="mt-2 text-text-secondary">{body}</p>
      </div>
      <Button onClick={onAction}>
        <ArrowLeft aria-hidden />
        {action}
      </Button>
    </div>
  )
}
