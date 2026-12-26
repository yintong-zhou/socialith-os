import { cn } from '@/lib/utils'

/**
 * Placeholder while a page or panel loads (brand guide §8.1). `label` is read out by screen readers. It appears after a short
 * delay (globals.css), because most local reads end before it would be seen and a flash looks like a glitch.
 */
export function Skeleton({ label, rows = 3, className }: { label: string; rows?: number; className?: string }) {
  return (
    <div role="status" className={cn('skeleton grid gap-3', className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} aria-hidden className={cn('h-4 rounded-input bg-surface-raised', index === rows - 1 && rows > 1 && 'w-2/3')} />
      ))}
    </div>
  )
}
