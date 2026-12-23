import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { intlLocale, useI18n } from '@/i18n'
import { localDay, withDay, withTime } from '@/lib/date-time'
import { place } from '@/lib/place'
import { cn } from '@/lib/utils'
import { monthGrid } from '../../../../shared/editorial-grid'

const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
const numbers = (length: number): string[] => Array.from({ length }, (_, index) => String(index).padStart(2, '0'))
const hours = numbers(24)
const minutes = numbers(60)

type DateTimeInputProps = Omit<ComponentProps<typeof Input>, 'type' | 'value' | 'onChange'> & {
  value: string
  onValueChange: (value: string) => void
}

/**
 * A datetime-local field with an app-styled calendar in place of the Chromium picker. Typing stays native.
 * Label it with `htmlFor`, not by wrapping: a wrapping label would also name and click the calendar.
 */
export function DateTimeInput({ value, onValueChange, disabled, className, ...props }: DateTimeInputProps) {
  const { locale, m } = useI18n()
  const t = m.controls
  const popoverId = useId()
  const anchor = useRef<HTMLDivElement>(null)
  const popover = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  /** UTC midnight on the 1st of the shown month. */
  const [month, setMonth] = useState(0)
  const [focus, setFocus] = useState('')

  useLayoutEffect(() => {
    if (!open) return
    const move = (): void => place(popover.current!, anchor.current!, 'start')
    move()
    document.addEventListener('scroll', move, true)
    window.addEventListener('resize', move)
    return () => {
      document.removeEventListener('scroll', move, true)
      window.removeEventListener('resize', move)
    }
  }, [open, month])

  useEffect(() => {
    if (open) popover.current?.querySelector<HTMLElement>('[data-day][tabindex="0"]')?.focus()
  }, [open])

  function toggled(next: boolean): void {
    setOpen(next)
    if (!next) return
    const day = value.slice(0, 10) || localDay()
    setFocus(day)
    setMonth(Date.parse(`${day.slice(0, 7)}-01`))
  }

  const shown = new Date(month)
  const weeks = monthGrid(shown.getUTCFullYear(), shown.getUTCMonth(), locale === 'it' ? 1 : 0)
  const days = weeks.flat()
  const today = localDay()
  const selected = value.slice(0, 10)
  const active = days.some(({ key, inMonth }) => inMonth && key === focus) ? focus : shown.toISOString().slice(0, 10)
  const [hour = '', minute = ''] = value.slice(11, 16).split(':')
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(intlLocale[locale], { timeZone: 'UTC', ...options })
  const fullDate = format({ dateStyle: 'full' })

  function shift(delta: number): void {
    setMonth(Date.UTC(shown.getUTCFullYear(), shown.getUTCMonth() + delta, 1))
  }

  function move(event: KeyboardEvent<HTMLDivElement>): void {
    const from = event.target instanceof HTMLElement ? event.target.dataset['day'] : undefined
    if (!(event.key in steps) || !from) return
    event.preventDefault()
    // ponytail: clamps at the grid edges; use the month buttons to change month.
    const index = days.findIndex(({ key }) => key === from)
    const { key } = days[Math.max(0, Math.min(days.length - 1, index + steps[event.key]!))]!
    popover.current?.querySelector<HTMLElement>(`[data-day="${key}"]`)?.focus()
  }

  return (
    <div ref={anchor} className={cn('relative', className)}>
      <Input {...props} type="datetime-local" value={value} disabled={disabled} className="pr-12"
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={(event) => {
          // The keys that open the Chromium picker.
          if (event.key !== ' ' && event.key !== 'F4' && !(event.altKey && event.key === 'ArrowDown')) return
          event.preventDefault()
          popover.current?.togglePopover(true)
        }} />
      <Button variant="icon" className="absolute top-px right-px size-[38px] disabled:bg-transparent" disabled={disabled}
        popoverTarget={popoverId} aria-label={t.openCalendar} title={t.openCalendar}>
        <CalendarDays aria-hidden />
      </Button>
      <div ref={popover} id={popoverId} popover="auto" role="dialog" aria-label={t.openCalendar} className="floating"
        onToggle={(event) => toggled(event.newState === 'open')}>
        {open && (
          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <Button variant="icon" aria-label={t.previousMonth} onClick={() => shift(-1)}><ChevronLeft aria-hidden /></Button>
              <span aria-live="polite" className="text-label capitalize">{format({ month: 'long', year: 'numeric' }).format(month)}</span>
              <Button variant="icon" aria-label={t.nextMonth} onClick={() => shift(1)}><ChevronRight aria-hidden /></Button>
            </div>
            <div className="grid grid-cols-7 gap-0.5 text-center" onKeyDown={move}>
              {weeks[0]!.map(({ key, at }) => (
                <span key={key} aria-hidden className="text-caption text-text-muted">{format({ weekday: 'narrow' }).format(at)}</span>
              ))}
              {days.map(({ key, at, inMonth }) => (
                <button key={key} type="button" data-day={key} tabIndex={key === active ? 0 : -1}
                  aria-label={fullDate.format(at)} aria-pressed={key === selected} aria-current={key === today ? 'date' : undefined}
                  onClick={() => { setFocus(key); onValueChange(withDay(value, key)) }}
                  className={cn('size-9 rounded-input text-label tabular-nums hover:bg-primary-soft', !inMonth && 'text-text-muted',
                    key === today && 'border border-primary',
                    key === selected && 'bg-primary text-on-primary hover:bg-primary-hover')}>
                  {new Date(at).getUTCDate()}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-center gap-2">
              <NativeSelect className="w-24" aria-label={t.hour} value={hour}
                onChange={(event) => onValueChange(withTime(value, { hour: event.target.value }))}>
                {!hour && <option value="">--</option>}
                {hours.map((option) => <option key={option}>{option}</option>)}
              </NativeSelect>
              <span aria-hidden>:</span>
              <NativeSelect className="w-24" aria-label={t.minute} value={minute}
                onChange={(event) => onValueChange(withTime(value, { minute: event.target.value }))}>
                {!minute && <option value="">--</option>}
                {minutes.map((option) => <option key={option}>{option}</option>)}
              </NativeSelect>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
