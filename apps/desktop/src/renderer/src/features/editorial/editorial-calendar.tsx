import { CalendarDays, ChevronLeft, ChevronRight, Download, List, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { intlLocale, useI18n } from '@/i18n'
import { wallTime, wallTimeFormatter, type EditorialEntry } from '../../../../shared/editorial'
import type { StudioError, StudioWorkspace } from '../../../../shared/studio'
import { MonthGrid } from './month-grid'
import { deviceTimeZone, TimeZoneSelect } from './time-zone-select'

function currentMonth(timeZone: string, at = Date.now()): number {
  const date = wallTime(wallTimeFormatter(timeZone), at)
  return Date.parse(`${date.slice(0, 7)}-01T00:00:00Z`)
}

function shiftMonth(at: number, months: number): number {
  const date = new Date(at)
  date.setUTCMonth(date.getUTCMonth() + months)
  return date.getTime()
}

function Agenda({ entries, title, empty, timeZone, busy, onOpen, onExport, onRecord }: {
  entries: EditorialEntry[]; title: string; empty: string; timeZone: string; busy: boolean
  onOpen: (id: string) => void; onExport: (entry: EditorialEntry) => void; onRecord: (reviewId: string) => void
}) {
  const { locale, m } = useI18n()
  const date = new Intl.DateTimeFormat(intlLocale[locale], { timeZone, month: 'short', day: 'numeric', weekday: 'short' })
  const time = new Intl.DateTimeFormat(intlLocale[locale], { timeZone, timeStyle: 'short' })
  return (
    <Card>
      <h2 className="mb-2 text-section-title">{title}</h2>
      {entries.length === 0 ? <p className="py-2 text-text-secondary">{empty}</p> : (
        <ul className="divide-y">
          {entries.map((entry) => {
            const planned = entry.status !== 'draft' ? entry.review?.planned : null
            return (
              <li key={entry.draftId} className="grid items-center gap-2 py-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
                <div className="min-w-0">
                  {planned ? (
                    <time dateTime={new Date(planned.at).toISOString()}>
                      <span className="block text-label">{date.format(planned.at)}</span>
                      <span className="block text-caption text-text-muted">{time.format(planned.at)}</span>
                    </time>
                  ) : <span className="block text-caption text-text-muted">{m.editorial.noTime}</span>}
                </div>
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{entry.caption.trim().split('\n')[0] || m.studio.untitled}</p>
                    <p className="text-caption text-text-muted">{m.studio.version(entry.revision)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={entry.status} label={m.status[entry.status]} />
                    <Button variant="secondary" disabled={busy} onClick={() => onOpen(entry.draftId)}>{m.editorial.openReview}</Button>
                    {entry.status === 'approved' && entry.review && <>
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

export function EditorialCalendar({ workspace, refresh, initialAt, onReview, onRecord }: {
  workspace: StudioWorkspace | undefined; refresh: number
  /** Opens the month of this moment instead of the current one. */
  initialAt?: number
  onReview: (id: string) => void; onRecord: (reviewId: string) => void
}) {
  const { locale, m } = useI18n()
  const { editorial, studio } = m
  const workspaceId = workspace?.id
  const [timeZone, setTimeZone] = useState(deviceTimeZone)
  const [month, setMonth] = useState(() => currentMonth(deviceTimeZone, initialAt))
  const [view, setView] = useState<'month' | 'list'>('list')
  const [entries, setEntries] = useState<EditorialEntry[]>()
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState<StudioError>()
  const [notice, setNotice] = useState('')
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    if (!workspaceId) return
    let active = true
    void window.socialith.listEditorialCalendar(workspaceId).then((result) => {
      if (!active) return
      if (result.ok) setEntries(result.value)
      else setError(result.error)
    }).catch(() => { if (active) setError('operationFailed') })
    return () => { active = false }
  }, [workspaceId, refresh, attempt])

  function reload(): void {
    setError(undefined)
    setAttempt((value) => value + 1)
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
  const scheduled = (entries ?? []).filter(({ status, review }) => status !== 'draft' && review?.planned)
  const planned = scheduled.filter(({ review }) => wallTime(byZone, review!.planned!.at).startsWith(monthKey))
    .sort((a, b) => a.review!.planned!.at - b.review!.planned!.at)
  const unplanned = (entries ?? []).filter(({ status, review }) => status === 'draft' || !review?.planned)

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
        </div>
      </header>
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
      {entries ? <>
        {view === 'month'
          ? <MonthGrid entries={scheduled} month={month} timeZone={timeZone} label={`${editorial.planned}, ${monthLabel}`} onOpen={onReview} />
          : <Agenda entries={planned} title={editorial.planned} empty={editorial.noPlanned}
            timeZone={timeZone} busy={exporting} onOpen={onReview} onRecord={onRecord} onExport={(entry) => void exportPost(entry)} />}
        <Agenda entries={unplanned} title={editorial.unscheduled} empty={editorial.noUnscheduled}
          timeZone={timeZone} busy={exporting} onOpen={onReview} onRecord={onRecord} onExport={(entry) => void exportPost(entry)} />
      </> : !error && <p role="status">{studio.loading}</p>}
    </div>
  )
}
