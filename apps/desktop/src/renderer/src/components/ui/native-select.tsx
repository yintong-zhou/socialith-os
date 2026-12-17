import { ChevronDown } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Native <select> styled to the input spec (40px, 6px radius, functional border).
 * ponytail: native popup list, swap for a Radix menu when a custom list design is needed.
 */
export function NativeSelect({
  className,
  icon,
  children,
  ...props
}: ComponentProps<'select'> & { icon?: ReactNode }) {
  return (
    <div className={cn('relative inline-flex items-center', className)}>
      {icon && (
        <span aria-hidden className="pointer-events-none absolute left-3 text-text-secondary [&_svg]:size-4">
          {icon}
        </span>
      )}
      <select
        className={cn(
          'h-10 w-full cursor-pointer appearance-none rounded-input border border-border-control bg-surface pr-9 text-label text-text transition-colors duration-(--duration-fast) hover:bg-surface-raised focus-visible:border-primary',
          icon ? 'pl-10' : 'pl-3'
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3 size-4 text-text-secondary" />
    </div>
  )
}
