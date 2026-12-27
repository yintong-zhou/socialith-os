import { useRef, useState, type KeyboardEvent } from 'react'
import { StatusBadge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { wallTime, wallTimeFormatter } from '../../../../shared/editorial'
import { itemsByDay, monthGrid, type CalendarItem } from '../../../../shared/editorial-grid'
import type { PlanSlot } from '../../../../shared/plan'
import { PublishedBefore, SlotBadge } from './plan-slot'

const visible = 3
const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

/** Month grid of planned posts and slots. `month` is UTC midnight on the 1st; `items` may span adjacent months. */
export function MonthGrid({ items, month, timeZone, label, onOpen, onOpenSlot }: {
  items: CalendarItem[]; month: number; timeZone: string; label: string; onOpen: (id: string) => void; onOpenSlot: (slot: PlanSlot) => void
}) {
  const { locale, m } = useI18n()
  const [focus, setFocus] = useState<string>()
  const [expanded, setExpanded] = useState<string>()
  // ponytail: "today" is fixed at mount; tick it if the page must stay open across midnight.
  const [now] = useState(Date.now)
  const grid = useRef<HTMLTableElement>(null)
  const start = new Date(month)
  const weeks = monthGrid(start.getUTCFullYear(), start.getUTCMonth(), locale === 'it' ? 1 : 0)
  const days = weeks.flat()
  const byDay = itemsByDay(items, timeZone)
  const today = wallTime(wallTimeFormatter(timeZone), now).slice(0, 10)
  const monthKey = start.toISOString().slice(0, 7)
  const active = days.some(({ key }) => key === focus) ? focus : today.startsWith(monthKey) ? today : `${monthKey}-01`
  // Grid days are calendar dates at UTC midnight; only entry times use the selected zone.
  const weekday = (style: 'short' | 'long') => new Intl.DateTimeFormat(intlLocale[locale], { timeZone: 'UTC', weekday: style })
  const [short, long] = [weekday('short'), weekday('long')]
  const fullDate = new Intl.DateTimeFormat(intlLocale[locale], { timeZone: 'UTC', dateStyle: 'full' })
  const time = new Intl.DateTimeFormat(intlLocale[locale], { timeZone, timeStyle: 'short' })

  function move(event: KeyboardEvent<HTMLTableElement>): void {
    if (!(event.target instanceof HTMLElement) || event.target.dataset.day === undefined) return
    const index = days.findIndex(({ key }) => key === active)
    const next = event.key in steps ? index + steps[event.key]!
      : event.key === 'Home' ? index - (index % 7) : event.key === 'End' ? index - (index % 7) + 6 : null
    if (next === null) return
    event.preventDefault()
    // ponytail: clamps at the grid edges; use the month buttons to change month.
    const key = days[Math.max(0, Math.min(days.length - 1, next))]!.key
    setFocus(key)
    grid.current?.querySelector<HTMLElement>(`[data-day="${key}"]`)?.focus()
  }

  return (
    <Card className="relative">
      <table ref={grid} role="grid" className="w-full table-fixed border-collapse" onKeyDown={move}>
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr>
            {weeks[0]!.map(({ key, at }) => (
              <th key={key} scope="col" className="pb-2 text-left text-caption font-normal text-text-muted">
                <abbr aria-label={long.format(at)} data-tooltip={long.format(at)} className="no-underline">{short.format(at)}</abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]!.key}>
              {week.map(({ key, at, inMonth }) => {
                const posts = byDay.get(key) ?? []
                const open = expanded === key
                const shown = open ? posts : posts.slice(0, visible)
                const tab = key === active ? 0 : -1
                return (
                  <td key={key} role="gridcell" data-day={key} tabIndex={tab} aria-current={key === today ? 'date' : undefined}
                    onFocus={() => setFocus(key)}
                    className={cn('h-28 border p-1 align-top', !inMonth && 'bg-surface-raised text-text-muted')}>
                    <time dateTime={key} className={cn('mb-1 inline-flex size-6 items-center justify-center rounded-full text-caption',
                      key === today && 'bg-primary text-on-primary')}>
                      <span aria-hidden>{new Date(at).getUTCDate()}</span>
                      <span className="sr-only">{fullDate.format(at)}</span>
                    </time>
                    {shown.length > 0 && (
                      <ul className="space-y-1">
                        {shown.map(({ at: planned, publishedBefore, entry, slot }) => (
                          <li key={slot ? slot.id : entry.draftId}>
                            <button type="button" tabIndex={tab} onClick={() => slot ? onOpenSlot(slot) : onOpen(entry.draftId)}
                              className={cn('grid w-full gap-1 rounded-input border bg-surface px-1.5 py-1 text-left text-caption text-text hover:bg-primary-soft @max-[55rem]:[&>span>svg]:hidden',
                                slot && 'border-dashed border-border-control')}>
                              {/* Under 55rem a day is too thin for the longest status: the badge keeps its icon and its name for screen readers,
                                  and the published marker leaves the room of its icon to the words. */}
                              <span className="flex flex-wrap items-center justify-between gap-1 @max-[55rem]:[&_svg+span]:sr-only">
                                <time dateTime={new Date(planned).toISOString()}>{time.format(planned)}</time>
                                {slot ? <SlotBadge slot={slot} /> : <StatusBadge status={entry.status} label={m.status[entry.status]} />}
                              </span>
                              <span className="truncate">{slot ? slot.angle : entry.caption.trim().split('\n')[0] || m.studio.untitled}</span>
                              <PublishedBefore value={publishedBefore} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {posts.length > visible && (
                      <button type="button" tabIndex={tab} aria-expanded={open} onClick={() => setExpanded(open ? undefined : key)}
                        className="mt-1 rounded-input px-1 text-caption text-primary hover:text-primary-hover">
                        {open ? m.editorial.fewerEntries : m.editorial.moreEntries(posts.length - visible)}
                      </button>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
