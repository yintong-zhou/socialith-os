import { Info } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '@/i18n'
import { place } from '@/lib/place'

/**
 * An explanation behind an information icon (brand guide §8). A native popover: a click opens it, Esc or a click outside closes it.
 * Put it beside a heading, a label or a legend, never inside: its text would become part of their name.
 * Only for how something works. What the operator must see before acting (errors, costs, what is sent, warnings) stays on the page.
 */
export function InfoNote({ about, children }: {
  /** What it explains, for screen readers: the heading or the label beside it. */
  about: string
  children: ReactNode
}) {
  const { m } = useI18n()
  const id = useId()
  const anchor = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  useLayoutEffect(() => {
    if (!open) return
    const move = (): void => { if (box.current && anchor.current) place(box.current, anchor.current, 'start') }
    move()
    window.addEventListener('resize', move)
    // The page scrolls inside `main`, and scroll events do not bubble.
    document.addEventListener('scroll', move, true)
    return () => {
      window.removeEventListener('resize', move)
      document.removeEventListener('scroll', move, true)
    }
  }, [open])

  return <>
    <button ref={anchor} type="button" popoverTarget={id} aria-expanded={open} aria-label={m.controls.about(about)}
      className="grid size-6 shrink-0 place-items-center rounded-full text-text-secondary transition-colors duration-(--duration-fast) ease-brand hover:bg-surface-raised hover:text-text aria-expanded:text-primary">
      <Info aria-hidden className="size-4" />
    </button>
    {/* React reports a toggle to the parents too, and a menu or a <details> around the note would take it for its own. */}
    <div ref={box} id={id} popover="auto" role="note" onToggle={(event) => { event.stopPropagation(); setOpen(event.newState === 'open') }}
      className="floating max-w-[min(22rem,calc(100vw-16px))] space-y-2 text-left text-sm font-normal tracking-normal whitespace-normal">
      {children}
    </div>
  </>
}
