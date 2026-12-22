import { ChevronDown } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { controlClass } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/**
 * Customizable <select> (`.select-brand` in globals.css, Chromium 135+): the option list uses brand tokens
 * instead of the OS popup, while keyboard, typeahead and screen reader support stay native.
 * Options must be plain text: no <selectedcontent> or rich option content.
 */
export function NativeSelect({
  className,
  icon,
  children,
  ...props
}: ComponentProps<'select'> & { icon?: ReactNode }) {
  return (
    <div className={cn('relative inline-flex min-w-0 max-w-full items-center', className)}>
      {icon && (
        <span aria-hidden className="pointer-events-none absolute left-3 text-text-secondary [&_svg]:size-4">
          {icon}
        </span>
      )}
      <select
        className={cn(
          controlClass,
          'select-brand cursor-pointer items-center pr-9 hover:bg-surface-raised',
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
