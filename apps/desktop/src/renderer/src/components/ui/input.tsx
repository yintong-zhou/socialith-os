import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

// Brand guide §8 and §8.1, shared by Input and NativeSelect: 40px, 6px radius, functional border,
// --primary border on focus (the ring is global), --danger border with aria-invalid, raised and muted when disabled.
// Type is set here: a control inside a <label> would otherwise take the label's size and weight.
// ponytail: no field wrapper (label above, error message with icon) until a real form needs one.
export const controlClass =
  'h-10 w-full rounded-input border border-border-control bg-surface text-body font-normal text-text transition-colors duration-(--duration-fast) ease-brand focus-visible:border-primary aria-invalid:border-danger user-invalid:border-danger user-invalid:focus-visible:border-danger disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-raised disabled:text-text-muted'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(controlClass, 'px-3 placeholder:text-text-muted', className)} {...props} />
}
