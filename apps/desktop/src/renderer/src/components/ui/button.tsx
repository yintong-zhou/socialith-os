import { cva, type VariantProps } from 'class-variance-authority'
import { LoaderCircle } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

// Brand guide §8 and §8.1. Disabled styling wins over every variant.
const buttonVariants = cva(
  'inline-flex min-h-10 max-w-full shrink-0 items-center justify-center gap-2 rounded-button py-1 text-label transition-colors duration-(--duration-fast) ease-brand disabled:pointer-events-none disabled:border-transparent disabled:bg-surface-raised disabled:text-border-control [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary:
          'bg-primary px-4 text-on-primary hover:bg-primary-hover active:shadow-[inset_0_2px_4px_color-mix(in_srgb,var(--on-primary)_35%,transparent)]',
        secondary:
          'border border-border-control bg-surface-raised px-4 text-text hover:bg-primary-soft',
        ghost: 'px-4 text-text-secondary hover:bg-surface-raised hover:text-text',
        danger:
          'border border-danger/40 bg-danger/10 px-4 text-danger hover:bg-danger/20',
        icon: 'size-10 min-h-0 p-0 text-text-secondary hover:bg-surface-raised hover:text-text [&_svg]:size-5'
      }
    },
    defaultVariants: { variant: 'primary' }
  }
)

type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    /** Shows a spinner and marks the button busy; pass the progressive label as children ("Scheduling…"). */
    loading?: boolean
  }

/** `title` becomes the app's tooltip (overlays.tsx), so the operating system never draws one. */
export function Button({ className, variant, loading = false, children, type = 'button', title, ...props }: ButtonProps) {
  return (
    <button
      data-tooltip={title}
      // A tooltip that says more than the name is also the description.
      aria-description={title !== props['aria-label'] ? title : undefined}
      type={type}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant }), className)}
      {...props}
    >
      {loading && <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}
      {children}
    </button>
  )
}
