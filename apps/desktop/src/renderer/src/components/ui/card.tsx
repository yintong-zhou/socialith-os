import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/** Level-1 surface: --surface, decorative border, 12px radius, 20px padding (brand guide §8). */
export function Card({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('rounded-card border bg-surface p-5', className)} {...props} />
}
