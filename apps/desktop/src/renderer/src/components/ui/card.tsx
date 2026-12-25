import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/**
 * Level-1 surface: --surface, decorative border, 12px radius, 20px padding (brand guide §8).
 * Its content adapts to the card with `@md:` and the like. On the card's own className they read the page instead.
 */
export function Card({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('@container rounded-card border bg-surface p-5', className)} {...props} />
}
