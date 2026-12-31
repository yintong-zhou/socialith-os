import { CalendarDays, ChevronLeft, ChevronRight, Download, List, Plus, RefreshCw, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { Skeleton } from '@/components/ui/skeleton'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { isOverdue, POST_STATES, postState, wallTime, wallTimeFormatter, type EditorialEntry, type PostState } from '../../../../shared/editorial'
import { calendarItems, unplannedEntries, unplannedInPlan, type CalendarItem } from '../../../../shared/editorial-grid'
import { openSlots, type PlanSlot } from '../../../../shared/plan'
import type { StudioDraft, StudioError, StudioWorkspace } from '../../../../shared/studio'
import { ArchivedDrafts } from './archived-drafts'
import { MonthGrid } from './month-grid'
import { OverdueMark, PublishedBefore, SlotSummary, StateBadge } from './plan-slot'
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

type AgendaRow = CalendarItem | { at: null; publishedBefore: EditorialEntry['publishedBefore']; state: PostState; entry: EditorialEntry; slot?: never }

function Agenda({ rows, title, empty, now, timeZone, allMonths = false, busyId, onOpen, onExport, onRecord, onOpenSlot, onCreateDraft }: {
  rows: AgendaRow[]; title: string; empty: string; now: number; timeZone: string
  /** The dates need their year. */
  allMonths?: boolean
  /** The draft being exported or restored. */
  busyId: string | undefined
  onOpen: (id: string) => void
  /** In Publishing. */
  onExport?: (entry: EditorialEntry) => void; onRecord?: (reviewId: string) => void
  /** In the editorial plan. */
  onOpenSlot?: (slot: PlanSlot) => void; onCreateDraft?: (slot: PlanSlot) => void
}) {
  const { locale, m } = useI18n()
  const date = new Intl.DateTimeFormat(intlLocale[locale], { timeZone, month: 'short', day: 'numeric', ...(allMonths ? { year: 'numeric' } : { weekday: 'short' }) })
  const time = new Intl.DateTimeFormat(intlLocale[locale], { timeZone, timeStyle: 'short' })
  const busy = busyId !== undefined
  return (
    <Card>
      <h2 className="mb-2 text-section-title">{title}</h2>
      {rows.length === 0 ? <p className="py-2 text-text-secondary">{empty}</p> : (
        <ul className="divide-y">
          {rows.map(({ at, publishedBefore, state, entry, slot }) => {
            const draftId = slot ? slot.draftId : entry.draftId
            const loading = busy && busyId === draftId
            return (
              <li key={slot ? slot.id : entry.draftId} className="grid items-center gap-2 py-3 @md:grid-cols-[7rem_minmax(0,1fr)]">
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
                    <p className="text-caption text-text-muted">{slot ? <SlotSummary slot={slot} /> : m.studio.version(entry.revision)}
                      {/* A published post may have gone out on another account: Analytics has the real one. */}
                      {entry?.review?.account && entry.status !== 'published' && ` · @${entry.review.account.handle}`}</p>
                    {entry && isOverdue(entry, now) && <OverdueMark />}
                    <PublishedBefore value={publishedBefore} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StateBadge state={state} />
                    {draftId
                      ? <Button variant="secondary" disabled={busy} onClick={() => onOpen(draftId)}>{m.editorial.openReview}</Button>
                      : slot && onCreateDraft && <Button disabled={busy} onClick={() => onCreateDraft(slot)}>{m.plan.createDraft}</Button>}
                    {slot && onOpenSlot && <Button variant="secondary" disabled={busy} onClick={() => onOpenSlot(slot)}>{m.plan.details}</Button>}
                    {onExport && onRecord && entry?.status === 'approved' && entry.review && <>
                      <Button variant="secondary" disabled={busy} onClick={() => onRecord(entry.review!.id)}>{m.editorial.recordPublished}</Button>
                      <Button disabled={busy} loading={loading} onClick={() => onExport(entry)}>
                        {!loading && <Download aria-hidden />}{loading ? m.studio.exporting : m.editorial.preparePost}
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

/**
 * One calendar for two pages (YIN-75). With `planning` it is the editorial plan in Strategy: every slot and post, on the month
 * grid. With `publishing` it is the queue of drafts and posts to review, export and record, without the empty slots: by month, or
 * every post in one state. Archived drafts can be restored there.
 */
export function EditorialCalendar({ workspace, refresh, initialAt, onReview, planning, publishing }: {
  workspace: StudioWorkspace; refresh: number
  /** Opens the month of this moment instead of the current one. */
  initialAt?: number
  onReview: (id: string) => void
} & ({
  /** `onStudio` starts the draft of the slot in Content Studio, or opens the one it has. */
  planning: {
    onStudio: (slot: PlanSlot) => void; onOpenBrief: () => void
    /** A slot was added, changed or removed. */
    onChanged: () => void
  }; publishing?: never
} | {
  publishing: { onRecord: (reviewId: string) => void; onOpenPlan: () => void }; planning?: never
})) {
  const { locale, m } = useI18n()
  const { editorial, plan, studio, notes: { create: notes } } = m
  const workspaceId = workspace.id
  const [timeZone, setTimeZone] = useState(deviceTimeZone)
  const [month, setMonth] = useState(() => currentMonth(deviceTimeZone, initialAt))
  const [view, setView] = useState<'month' | 'list'>(planning ? 'month' : 'list')
  /** In Publishing: every post in this state, whatever its month. */
  const [state, setState] = useState<PostState>()
  /** `now` is the time of the loading: it decides what is overdue. */
  const [calendar, setCalendar] = useState<{ entries: EditorialEntry[]; slots: PlanSlot[]; archived: StudioDraft[]; now: number }>()
  /** Null adds a slot. */
  const [opened, setOpened] = useState<PlanSlot | null>()
  /** 'hidden' keeps the run and its proposal while the operator does something else. */
  const [proposing, setProposing] = useState<'open' | 'hidden'>()
  const [openedAt, setOpenedAt] = useState(initialAt)
  if (initialAt !== openedAt) {
    setOpenedAt(initialAt)
    if (initialAt !== undefined) {
      setMonth(currentMonth(timeZone, initialAt))
      setState(undefined)
    }
  }
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState<StudioError>()
  const [notice, setNotice] = useState('')
  /** The draft being exported or restored. */
  const [busyId, setBusyId] = useState<string>()
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    let active = true
    void Promise.all([
      window.socialith.listEditorialCalendar(workspaceId), window.socialith.listPlanSlots(workspaceId), window.socialith.listArchivedDrafts(workspaceId)
    ]).then(([entries, slots, archived]) => {
      if (!active) return
      if (!entries.ok) setError(entries.error)
      else if (!slots.ok) setError(slots.error)
      else if (!archived.ok) setError(archived.error)
      else setCalendar({ entries: entries.value, slots: slots.value, archived: archived.value, now: Date.now() })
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
    setOpened(undefined)
    next()
  }

  async function exportPost(entry: EditorialEntry): Promise<void> {
    if (!entry.review || busyId) return
    setBusyId(entry.draftId)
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
      setBusyId(undefined)
    }
  }

  async function restore(draftId: string): Promise<void> {
    if (busyId) return
    setBusyId(draftId)
    setError(undefined)
    setNotice('')
    try {
      const result = await window.socialith.restoreDraft(workspaceId, draftId)
      if (result.ok) {
        const { entry, slotTime } = result.value
        // Where the calendar shows it: a draft at its slot, any other post at its own time.
        const planned = (entry.status === 'draft' && slotTime) || entry.time
        if (planned) setMonth(currentMonth(timeZone, planned.at))
        setNotice(editorial.restored)
        // The button that had the focus goes away with its row.
        heading.current?.focus()
      } else setError(result.error)
      setAttempt((value) => value + 1)
    } catch {
      setError('operationFailed')
    } finally {
      setBusyId(undefined)
    }
  }

  const byZone = wallTimeFormatter(timeZone)
  const monthLabel = new Intl.DateTimeFormat(intlLocale[locale], { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(month)
  const monthKey = new Date(month).toISOString().slice(0, 7)
  const entries = calendar?.entries ?? []
  // An empty slot is planning only. One with a draft is on its way to publication.
  const slots = openSlots(calendar?.slots ?? [], entries).filter(({ draftId }) => planning || draftId)
  const items = calendarItems(entries, slots)
  const planned = items.filter(({ at }) => wallTime(byZone, at).startsWith(monthKey))
  const unplanned = (planning ? unplannedInPlan : unplannedEntries)(entries, slots)
    .map((entry) => ({ at: null, publishedBefore: entry.publishedBefore, state: postState(entry), entry }))
  const inState = (value: PostState): AgendaRow[] => [...items, ...unplanned].filter((row) => row.state === value)
  const now = calendar?.now ?? 0
  const agenda = {
    now, timeZone, busyId, onOpen: onReview,
    ...(planning ? { onOpenSlot: setOpened, onCreateDraft: planning.onStudio }
      : { onRecord: publishing.onRecord, onExport: (entry: EditorialEntry) => void exportPost(entry) })
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-1">
          {planning ? <h2 className="text-section-title">{plan.title}</h2> : <h1 className="text-page-title">{m.nav.publishing}</h1>}
          <InfoNote about={planning ? plan.title : m.nav.publishing}><p>{planning ? plan.intro : editorial.publishingIntro}</p></InfoNote>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <TimeZoneSelect value={timeZone} onChange={setTimeZone} note={notes.timeZone} />
          <Button variant="icon" title={editorial.reload} aria-label={editorial.reload} disabled={busyId !== undefined}
            onClick={reload}><RefreshCw aria-hidden /></Button>
          {planning ? <>
            <Button disabled={!calendar} onClick={() => { setNotice(''); setProposing('open') }}><Sparkles aria-hidden />{plan.week.propose}</Button>
            <Button variant="secondary" onClick={() => setOpened(null)}><Plus aria-hidden />{plan.add}</Button>
          </> : <Button variant="secondary" onClick={publishing.onOpenPlan}><CalendarDays aria-hidden />{plan.open}</Button>}
        </div>
      </header>
      {planning && proposing && calendar && <WeekDialog workspaceId={workspace.id} open={proposing === 'open'} onOpen={(open) => setProposing(open ? 'open' : 'hidden')}
        timeZone={timeZone} slots={calendar.slots} entries={entries}
        onClose={() => setProposing(undefined)} onChanged={reload} onOpenStrategy={planning.onOpenBrief}
        onSaved={(count, local) => {
          setProposing(undefined)
          setNotice(plan.week.added(count))
          setMonth(Date.parse(`${local.slice(0, 7)}-01`))
          reload()
          planning.onChanged()
        }} />}
      {publishing && calendar && <div className="flex items-center gap-1">
        <div role="group" aria-label={editorial.filter} className="flex flex-wrap gap-1">
          {[undefined, ...POST_STATES].map((value) => (
            <Button key={value ?? 'month'} variant={state === value ? 'secondary' : 'ghost'} aria-pressed={state === value} onClick={() => setState(value)}>
              {value ? <>{m.status[value]} <span className="text-text-muted tabular-nums">{inState(value).length}</span></> : editorial.byMonth}
            </Button>
          ))}
        </div>
        <InfoNote about={editorial.filter}><p>{notes.states}</p><p>{notes.overdue}</p></InfoNote>
      </div>}
      {!state && <div className="flex flex-wrap items-center gap-2 border-y py-2">
        <Button variant="icon" title={editorial.previousMonth} aria-label={editorial.previousMonth}
          onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft aria-hidden /></Button>
        <h2 ref={heading} tabIndex={-1} className="text-section-title outline-none">{monthLabel}</h2>
        <Button variant="icon" title={editorial.nextMonth} aria-label={editorial.nextMonth}
          onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight aria-hidden /></Button>
        <Button variant="ghost" onClick={() => setMonth(currentMonth(timeZone))}>{editorial.currentMonth}</Button>
        <div role="group" aria-label={editorial.view} className="ml-auto flex gap-1 @max-2xl:hidden">
          {([['month', CalendarDays, editorial.monthView], ['list', List, editorial.listView]] as const).map(([value, Icon, label]) => (
            <Button key={value} variant={view === value ? 'secondary' : 'ghost'} aria-pressed={view === value}
              onClick={() => setView(value)}><Icon aria-hidden />{label}</Button>
          ))}
        </div>
      </div>}
      {error && <p role="alert" className="text-danger">{studio.errors[error]}</p>}
      {notice && <p role="status" className="text-success">{notice}</p>}
      {calendar && state ? (
        // The last published first: the others start from what is due.
        <Agenda rows={state === 'published' ? inState(state).toReversed() : inState(state)} title={m.status[state]} empty={editorial.noneInState} allMonths {...agenda} />
      ) : calendar ? <>
        {/* Seven columns do not fit a narrow page: the list takes over there and the chosen view comes back with the space. */}
        {view === 'month' && <div className="@max-2xl:hidden">
          <MonthGrid items={items} now={now} month={month} timeZone={timeZone} label={`${editorial.planned}, ${monthLabel}`} onOpen={onReview}
            onOpenSlot={(slot) => { if (planning) setOpened(slot); else if (slot.draftId) onReview(slot.draftId) }} />
        </div>}
        <div className={cn(view === 'month' && '@2xl:hidden')}>
          <Agenda rows={planned} title={editorial.planned} empty={planning ? plan.nothingPlanned : editorial.noPlanned} {...agenda} />
        </div>
        {(publishing || unplanned.length > 0) && <Agenda rows={unplanned} title={editorial.unscheduled} empty={editorial.noUnscheduled} {...agenda} />}
        {publishing && calendar.archived.length > 0 && <ArchivedDrafts drafts={calendar.archived} timeZone={timeZone} busyId={busyId}
          onRestore={(draftId) => void restore(draftId)} />}
      </> : !error && <Skeleton label={studio.loading} rows={6} className="[&>div]:h-20" />}
      {planning && opened !== undefined && <SlotDialog key={opened?.id ?? 'new'} workspaceId={workspace.id} slot={opened} timeZone={timeZone}
        entry={entries.find(({ draftId }) => draftId === opened?.draftId)}
        onClose={() => setOpened(undefined)} onChanged={() => { reload(); planning.onChanged() }} onStudio={(slot) => leaveTo(() => planning.onStudio(slot))}
        onReview={(id) => leaveTo(() => onReview(id))} />}
    </div>
  )
}
