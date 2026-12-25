import { CalendarDays, ChevronLeft, ChevronRight, Download, List, Plus, RefreshCw, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { usePageShown } from '@/components/layout/kept-pages'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { intlLocale, useI18n } from '@/i18n'
import { wallTime, wallTimeFormatter, type EditorialEntry } from '../../../../shared/editorial'
import { calendarItems, type CalendarItem } from '../../../../shared/editorial-grid'
import { openSlots, type PlanSlot } from '../../../../shared/plan'
import type { StudioError, StudioWorkspace } from '../../../../shared/studio'
import { MonthGrid } from './month-grid'
import { SlotBadge, SlotSummary } from './plan-slot'
import { SlotDialog } from './slot-dialog'
import { deviceTimeZone, TimeZoneSelect } from './time-zone-select'
import { WeekDialog } from './week-dialog'

function currentMonth(timeZone: string, at = Date.now()): number {
  const date = wallTime(wallTimeFormatter(timeZone), at)
  return Date.parse(`${date.slice(0, 7)}-01T00:00:00Z`)
}

function shiftMonth(at: number, months: number): number {
  const date = new Date(at)
  date.setUTCMonth(date.getUTCMonth() + months)
  return date.getTime()
}

type AgendaRow = CalendarItem | { at: null; entry: EditorialEntry; slot?: never }

function Agenda({ rows, title, empty, timeZone, busy, onOpen, onExport, onRecord, onEditSlot, onCreateDraft }: {
  rows: AgendaRow[]; title: string; empty: string; timeZone: string; busy: boolean
  onOpen: (id: string) => void; onExport: (entry: EditorialEntry) => void; onRecord: (reviewId: string) => void
  onEditSlot: (slot: PlanSlot) => void; onCreateDraft: (slot: PlanSlot) => void
}) {
  const { locale, m } = useI18n()
  const date = new Intl.DateTimeFormat(intlLocale[locale], { timeZone, month: 'short', day: 'numeric', weekday: 'short' })
  const time = new Intl.DateTimeFormat(intlLocale[locale], { timeZone, timeStyle: 'short' })
  return (
    <Card>
      <h2 className="mb-2 text-section-title">{title}</h2>
      {rows.length === 0 ? <p className="py-2 text-text-secondary">{empty}</p> : (
        <ul className="divide-y">
          {rows.map(({ at, entry, slot }) => {
            const draftId = slot ? slot.draftId : entry.draftId
            return (
              <li key={slot ? slot.id : entry.draftId} className="grid items-center gap-2 py-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
                <div className="min-w-0">
                  {at !== null ? (
                    <time dateTime={new Date(at).toISOString()}>
                      <span className="block text-label">{date.format(at)}</span>
                      <span className="block text-caption text-text-muted">{time.format(at)}</span>
                    </time>
                  ) : <span className="block text-caption text-text-muted">{m.editorial.noTime}</span>}
                </div>
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{slot ? slot.angle : entry.caption.trim().split('\n')[0] || m.studio.untitled}</p>
                    <p className="text-caption text-text-muted">{slot ? <SlotSummary slot={slot} /> : m.studio.version(entry.revision)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {slot ? <SlotBadge slot={slot} /> : <StatusBadge status={entry.status} label={m.status[entry.status]} />}
                    {draftId
                      ? <Button variant="secondary" disabled={busy} onClick={() => onOpen(draftId)}>{m.editorial.openReview}</Button>
                      : slot && <Button disabled={busy} onClick={() => onCreateDraft(slot)}>{m.plan.createDraft}</Button>}
                    {slot && <Button variant="secondary" disabled={busy} onClick={() => onEditSlot(slot)}>{m.plan.edit}</Button>}
                    {entry?.status === 'approved' && entry.review && <>
                      <Button variant="secondary" disabled={busy} onClick={() => onRecord(entry.review!.id)}>{m.editorial.recordPublished}</Button>
                      <Button disabled={busy} onClick={() => onExport(entry)} className="h-auto min-h-10 whitespace-normal py-2">
                        <Download aria-hidden />{m.editorial.preparePost}
                      </Button>
                    </>}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

export function EditorialCalendar({ workspace, refresh, initialAt, onReview, onRecord, onCreateDraft, onOpenStrategy }: {
  workspace: StudioWorkspace | undefined; refresh: number
  /** Opens the month of this moment instead of the current one. */
  initialAt?: number
  onReview: (id: string) => void; onRecord: (reviewId: string) => void
  onCreateDraft: (slot: PlanSlot) => void; onOpenStrategy: () => void
}) {
  const { locale, m } = useI18n()
  const { editorial, plan, studio } = m
  const workspaceId = workspace?.id
  const [timeZone, setTimeZone] = useState(deviceTimeZone)
  const [month, setMonth] = useState(() => currentMonth(deviceTimeZone, initialAt))
  const [view, setView] = useState<'month' | 'list'>('list')
  const [calendar, setCalendar] = useState<{ entries: EditorialEntry[]; slots: PlanSlot[] }>()
  /** Null adds a slot. */
  const [editing, setEditing] = useState<PlanSlot | null>()
  /** 'hidden' keeps the run and its proposal while the operator does something else. */
  const [proposing, setProposing] = useState<'open' | 'hidden'>()
  const [openedAt, setOpenedAt] = useState(initialAt)
  if (initialAt !== openedAt) {
    setOpenedAt(initialAt)
    if (initialAt !== undefined) setMonth(currentMonth(timeZone, initialAt))
  }
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState<StudioError>()
  const [notice, setNotice] = useState('')
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    if (!workspaceId) return
    let active = true
    void Promise.all([window.socialith.listEditorialCalendar(workspaceId), window.socialith.listPlanSlots(workspaceId)]).then(([entries, slots]) => {
      if (!active) return
      if (!entries.ok) setError(entries.error)
      else if (!slots.ok) setError(slots.error)
      else setCalendar({ entries: entries.value, slots: slots.value })
    }).catch(() => { if (active) setError('operationFailed') })
    return () => { active = false }
  }, [workspaceId, refresh, attempt])

  function reload(): void {
    setError(undefined)
    setAttempt((value) => value + 1)
  }
  usePageShown(reload)

  /** The page can stay mounted after a page change, and an open modal dialog would block the next one. */
  function leaveTo(next: () => void): void {
    setEditing(undefined)
    next()
  }

  async function exportPost(entry: EditorialEntry): Promise<void> {
    if (!workspaceId || !entry.review || exporting) return
    setExporting(true)
    setError(undefined)
    setNotice('')
    try {
      const { draftId, versionId, review } = entry
      const result = await window.socialith.exportApprovedPackage(workspaceId, { draftId, versionId, reviewId: review.id })
      if (result.ok && result.value) setNotice(studio.exported(result.value.folder))
      if (!result.ok) {
        setError(result.error)
        if (result.error === 'reviewChanged' || result.error === 'draftArchived') setAttempt((value) => value + 1)
      }
    } catch {
      setError('operationFailed')
    } finally {
      setExporting(false)
    }
  }

  if (!workspace) return <div className="space-y-2"><h1 className="text-page-title">{editorial.calendar}</h1>
    <p>{editorial.noWorkspace}</p></div>
  const byZone = wallTimeFormatter(timeZone)
  const monthLabel = new Intl.DateTimeFormat(intlLocale[locale], { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(month)
  const monthKey = new Date(month).toISOString().slice(0, 7)
  const entries = calendar?.entries ?? []
  const slots = openSlots(calendar?.slots ?? [], entries)
  const items = calendarItems(entries, slots)
  const planned = items.filter(({ at }) => wallTime(byZone, at).startsWith(monthKey))
  const inSlot = new Set(slots.map(({ draftId }) => draftId))
  const unplanned = entries.filter(({ draftId, status, review }) => (status === 'draft' || !review?.planned) && !inSlot.has(draftId))
    .map((entry) => ({ at: null, entry }))
  const agenda = {
    timeZone, busy: exporting, onOpen: onReview, onRecord, onExport: (entry: EditorialEntry) => void exportPost(entry), onEditSlot: setEditing, onCreateDraft
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-page-title">{editorial.calendar}</h1>
          <p className="mt-1 text-text-secondary">{workspace.name}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <TimeZoneSelect value={timeZone} onChange={setTimeZone} />
          <Button variant="icon" title={editorial.reload} aria-label={editorial.reload} disabled={exporting}
            onClick={reload}><RefreshCw aria-hidden /></Button>
          <Button variant="secondary" disabled={!calendar} onClick={() => { setNotice(''); setProposing('open') }}><Sparkles aria-hidden />{plan.week.propose}</Button>
          <Button onClick={() => setEditing(null)}><Plus aria-hidden />{plan.add}</Button>
        </div>
      </header>
      {proposing && calendar && <WeekDialog workspaceId={workspace.id} open={proposing === 'open'} onOpen={(open) => setProposing(open ? 'open' : 'hidden')}
        timeZone={timeZone} slots={calendar.slots} entries={entries}
        onClose={() => setProposing(undefined)} onChanged={reload} onOpenStrategy={onOpenStrategy}
        onSaved={(count, local) => {
          setProposing(undefined)
          setNotice(plan.week.added(count))
          setMonth(Date.parse(`${local.slice(0, 7)}-01`))
          reload()
        }} />}
      <div className="flex flex-wrap items-center gap-2 border-y py-2">
        <Button variant="icon" title={editorial.previousMonth} aria-label={editorial.previousMonth}
          onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft aria-hidden /></Button>
        <h2 className="text-section-title">{monthLabel}</h2>
        <Button variant="icon" title={editorial.nextMonth} aria-label={editorial.nextMonth}
          onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight aria-hidden /></Button>
        <Button variant="ghost" onClick={() => setMonth(currentMonth(timeZone))}>{editorial.currentMonth}</Button>
        <div role="group" aria-label={editorial.view} className="ml-auto flex gap-1">
          {([['month', CalendarDays, editorial.monthView], ['list', List, editorial.listView]] as const).map(([value, Icon, label]) => (
            <Button key={value} variant={view === value ? 'secondary' : 'ghost'} aria-pressed={view === value}
              onClick={() => setView(value)}><Icon aria-hidden />{label}</Button>
          ))}
        </div>
      </div>
      {error && <p role="alert" className="text-danger">{studio.errors[error]}</p>}
      {notice && <p role="status" className="text-success">{notice}</p>}
      {calendar ? <>
        {view === 'month'
          ? <MonthGrid items={items} month={month} timeZone={timeZone} label={`${editorial.planned}, ${monthLabel}`} onOpen={onReview} onEditSlot={setEditing} />
          : <Agenda rows={planned} title={editorial.planned} empty={editorial.noPlanned} {...agenda} />}
        <Agenda rows={unplanned} title={editorial.unscheduled} empty={editorial.noUnscheduled} {...agenda} />
      </> : !error && <p role="status">{studio.loading}</p>}
      {editing !== undefined && <SlotDialog key={editing?.id ?? 'new'} workspaceId={workspace.id} slot={editing} timeZone={timeZone}
        onClose={() => setEditing(undefined)} onChanged={reload} onCreateDraft={(slot) => leaveTo(() => onCreateDraft(slot))} onOpenStrategy={() => leaveTo(onOpenStrategy)}
        onReview={(id) => { setEditing(undefined); onReview(id) }} />}
    </div>
  )
}
