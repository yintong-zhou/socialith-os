import { animate, createScope, stagger, utils } from 'animejs'
import {
  ArrowRight,
  ChartLine,
  MessageSquareWarning,
  PencilLine,
  Plus,
  Send,
  type LucideIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { Skeleton } from '@/components/ui/skeleton'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { WorkspaceForm } from '@/features/content-studio/content-studio'
import { StateBadge } from '@/features/editorial/plan-slot'
import { intlLocale, useI18n } from '@/i18n'
import { animeEase, reducedMotionQuery } from '@/lib/motion'
import { cn } from '@/lib/utils'
import type { ModuleId } from '@/modules'
import type { EditorialEntry } from '../../../../shared/editorial'
import { calendarItems } from '../../../../shared/editorial-grid'
import { nextActions, type NextAction } from '../../../../shared/next-actions'
import { openSlots, type PlanSlot } from '../../../../shared/plan'
import type { Publication } from '../../../../shared/publications'
import type { StudioResult, StudioWorkspace } from '../../../../shared/studio'
import { PerformanceTable } from './performance-chart'

type Navigate = (module: ModuleId) => void
type OpenAction = {
  onNavigate: Navigate; onReview: (draftId: string) => void
  /** Opens the draft in Content Studio. */
  onEdit: (draftId: string) => void
  /** Opens Publishing on the month of `at`: an overdue post can be in an earlier one. */
  onOpenCalendar: (at: number) => void
}
/** Posts, plan and publications of the workspace, read at `now`. */
type Work = { entries: EditorialEntry[]; slots: PlanSlot[]; publications: Publication[]; now: number }

/** Read once for the next actions and the upcoming content. Undefined until there is an answer for this workspace. */
function useWork(workspaceId: string | undefined, refresh: number): { result: StudioResult<Work> | undefined; retry: () => void } {
  // Replaced only by a newer answer: a reload keeps the items on screen, and a failed one takes them away.
  const [loaded, setLoaded] = useState<{ workspaceId: string; result: StudioResult<Work> }>()
  const [attempt, setAttempt] = useState(0)

  // Windows open and close, and days end, while the page stays untouched: read again every minute, and at once on focus.
  useEffect(() => {
    const reload = () => setAttempt((value) => value + 1)
    const timer = setInterval(reload, 60_000)
    window.addEventListener('focus', reload)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', reload)
    }
  }, [])

  useEffect(() => {
    if (!workspaceId) return
    let active = true
    const { socialith } = window
    const show = (result: StudioResult<Work>) => { if (active) setLoaded({ workspaceId, result }) }
    void Promise.all([
      socialith.listEditorialCalendar(workspaceId), socialith.listPlanSlots(workspaceId), socialith.listPublications(workspaceId)
    ]).then(([entries, slots, library]) => {
      show(!entries.ok ? entries : !slots.ok ? slots : !library.ok ? library
        : { ok: true, value: { entries: entries.value, slots: slots.value, publications: library.value.publications, now: Date.now() } })
    }).catch(() => show({ ok: false, error: 'operationFailed' }))
    return () => { active = false }
  }, [workspaceId, refresh, attempt])

  return {
    result: loaded?.workspaceId === workspaceId ? loaded?.result : undefined,
    retry: () => { setLoaded(undefined); setAttempt((value) => value + 1) }
  }
}

export function OverviewPage({ workspace, workspacesLoading, refresh, startPath, onCreateWorkspace, onNavigate, onOpenAccounts, onOpenPlan, ...open }: {
  workspace?: StudioWorkspace
  /** Shown in place of the next actions while the workspaces are not known yet. False once they are. */
  workspacesLoading: ReactNode
  refresh: number
  /** The steps to the first post. Renders nothing once there is one. */
  startPath: ReactNode
  onCreateWorkspace: (name: string) => Promise<void>
  onOpenAccounts: () => void
  /** Opens the editorial plan in Strategy, on the month of `at`. */
  onOpenPlan: (at?: number) => void
} & OpenAction) {
  const { m } = useI18n()
  const o = m.overview
  const notes = m.notes.measure.overview
  const work = useWork(workspace?.id, refresh)
  const root = useRef<HTMLDivElement>(null)
  /** There is surely no workspace yet: only its form makes sense. */
  const starting = !workspace && !workspacesLoading
  /** Without a draft the start path has the main action. */
  const guided = work.result?.ok && work.result.value.entries.length === 0

  // One entrance per visit: blocks fade and rise 4px in reading order. Set before paint, so nothing flashes.
  useLayoutEffect(() => {
    const scope = createScope({ root, mediaQueries: { reduce: reducedMotionQuery } }).add((self) => {
      if (self?.matches.reduce) return
      utils.set('[data-enter]', { opacity: 0, y: 4 })
      animate('[data-enter]', { opacity: 1, y: 0, duration: 220, delay: stagger(40), ease: animeEase })
    })
    return () => scope.revert()
  }, [])

  return (
    <div ref={root} className="flex flex-col gap-5">
      <div data-enter className="mb-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-1">
            <h1 className="text-page-title">{o.title}</h1>
            <InfoNote about={o.title}><p>{notes.page}</p></InfoNote>
          </div>
          <p className="mt-1 text-text-secondary">{o.subtitle}</p>
        </div>
        {!starting && <Button variant={guided ? 'secondary' : 'primary'} onClick={() => onNavigate('contentStudio')}>
          <Plus aria-hidden />
          {o.createContent}
        </Button>}
      </div>

      {starting ? (
        <Card className="grid gap-4">
          <div>
            <h2 className="text-section-title">{o.start.title}</h2>
            <p className="mt-1 max-w-prose text-text-secondary">{o.start.body}</p>
          </div>
          <WorkspaceForm onCreate={onCreateWorkspace} />
        </Card>
      ) : <>
        {startPath}
        <div data-enter className="grid grid-cols-1 gap-5 @5xl:grid-cols-12">
          <Card className="@5xl:col-span-8">
            <div className="flex items-center gap-1">
              <h2 className="text-card-title">{o.performance.title}</h2>
              <InfoNote about={o.performance.title}><p>{notes.median}</p><p>{notes.reach}</p></InfoNote>
            </div>
            <p className="mt-2 mb-4 text-text-secondary">{o.performance.intro}</p>
            {workspace && <PerformanceTable key={workspace.id} workspaceId={workspace.id} accounts={workspace.accounts} refresh={refresh}
              onOpenAnalytics={() => onNavigate('analytics')} onOpenAccounts={onOpenAccounts} />}
          </Card>
          <Card className="@5xl:col-span-4">
            <div className="flex items-center gap-1">
              <h2 className="text-card-title">{o.actions.title}</h2>
              <InfoNote about={o.actions.title}><p>{notes.actions}</p></InfoNote>
            </div>
            <p className="mt-2 mb-4 text-text-secondary">{o.actions.intro}</p>
            {workspace ? <WorkResult {...work}>{(value) => <NextActions work={value} onNavigate={onNavigate} {...open} />}</WorkResult>
              : workspacesLoading}
          </Card>
        </div>

        <Card data-enter className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="flex items-center gap-1">
              <h2 className="text-card-title">{o.upcoming.title}</h2>
              <InfoNote about={o.upcoming.title}><p>{notes.upcoming}</p></InfoNote>
            </div>
            <TextLink onClick={() => onOpenPlan()}>{o.upcoming.openCalendar}</TextLink>
          </div>
          {workspace && <WorkResult {...work} className="mx-5 mb-5">{(value) => <UpcomingContent work={value} onReview={open.onReview} onOpenPlan={onOpenPlan} />}</WorkResult>}
        </Card>
      </>}
    </div>
  )
}

function WorkResult({ result, retry, className, children }: ReturnType<typeof useWork> & { className?: string; children: (work: Work) => ReactNode }) {
  const { m } = useI18n()
  return <>
    {!result && <Skeleton label={m.studio.loading} className={cn('[&>div]:h-14', className)} />}
    {/* Always mounted, so screen readers announce what replaces the placeholder and later changes. */}
    <div aria-live="polite">
      {result && (result.ok ? children(result.value) : (
        <div className={cn('flex flex-wrap items-center gap-3', className)}>
          <p role="alert" className="text-danger">{m.studio.errors[result.error]}</p>
          <Button variant="secondary" onClick={retry}>{m.studio.retry}</Button>
        </div>
      ))}
    </div>
  </>
}

function NextActions({ work: { entries, publications, now }, ...open }: { work: Work } & OpenAction) {
  const { m } = useI18n()
  const actions = nextActions(entries, publications, now, new Date(now).setHours(24, 0, 0, 0))
  if (!actions.length) return <p>{m.overview.actions.none}</p>
  return (
    <ul className="divide-y border-y">
      {actions.map((action) => <ActionRow key={action.kind} action={action} {...open} />)}
    </ul>
  )
}

function ActionRow({ action, onNavigate, onReview, onEdit, onOpenCalendar }: { action: NextAction } & OpenAction) {
  const { m, locale } = useI18n()
  const a = m.overview.actions
  const date = new Intl.DateTimeFormat(intlLocale[locale], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

  function content(): { icon: LucideIcon; title: string; time: string; button: string; open: () => void } {
    switch (action.kind) {
      case 'metrics': return {
        icon: ChartLine,
        title: (action.open ? a.metrics : a.metricsLater)(action.count),
        time: (action.open ? a.closes : a.opens)(m.publications.windows[action.window], date.format(action.at)),
        button: a.openMetrics,
        open: () => onNavigate('analytics')
      }
      case 'posts': return {
        icon: Send,
        title: a.posts(action.count),
        time: (action.overdue ? a.overdue : a.planned)(date.format(action.at)),
        button: a.openCalendar,
        open: () => onOpenCalendar(action.at)
      }
      case 'reviews': return {
        icon: PencilLine,
        title: a.reviews(action.count),
        time: action.at === null ? a.noTime : a.planned(date.format(action.at)),
        button: a.openReview,
        open: () => onReview(action.draftId)
      }
      case 'changes': return {
        icon: MessageSquareWarning,
        title: a.changes(action.count),
        time: action.at === null ? a.noTime : a.planned(date.format(action.at)),
        button: a.editDraft,
        open: () => onEdit(action.draftId)
      }
    }
  }

  const { icon: Icon, title, time, button, open } = content()
  return (
    <li className="flex gap-3 py-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-button border bg-surface-raised text-text-secondary">
        <Icon aria-hidden className="size-5" />
      </span>
      {/* The button moves below the text when the card is too narrow for both. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 grow basis-40">
          <p className="font-medium text-text">{title}</p>
          <p className="flex flex-wrap gap-x-2 text-caption text-text-muted">
            <span className="truncate text-text-secondary">{action.caption.trim().split('\n')[0] || m.studio.untitled}</span>
            <span>{time}</span>
          </p>
        </div>
        <Button variant="secondary" onClick={open}>{button}</Button>
      </div>
    </li>
  )
}

/** The next slots and posts of the plan. What is overdue is in the next actions instead. */
function UpcomingContent({ work: { entries, slots, now }, onReview, onOpenPlan }: {
  work: Work; onReview: (draftId: string) => void; onOpenPlan: (at: number) => void
}) {
  const { m, locale } = useI18n()
  const u = m.overview.upcoming
  const lang = intlLocale[locale]
  const day = new Intl.DateTimeFormat(lang, { weekday: 'short', month: 'short', day: 'numeric' })
  const time = new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const items = calendarItems(entries, openSlots(slots, entries)).filter(({ at, state }) => at >= now && state !== 'published').slice(0, 5)
  if (!items.length) return <p className="px-5 pb-5">{u.none}</p>

  // In a narrow card each post becomes two lines: title and status, then its time.
  return (
    <table className="w-full text-left @max-xl:block">
      <thead className="text-caption text-text-muted @max-xl:sr-only">
        <tr className="h-10 border-y">
          <th scope="col" className="px-5 font-normal">{u.contentTitle}</th>
          <th scope="col" className="px-5 font-normal">{u.schedule}</th>
          <th scope="col" className="px-5 font-normal">{u.status}</th>
        </tr>
      </thead>
      <tbody className="@max-xl:block @max-xl:border-t">
        {items.map(({ at, state, slot, entry }) => {
          const draftId = slot ? slot.draftId : entry.draftId
          return (
            <tr key={slot ? slot.id : entry.draftId} className="h-12 border-b last:border-0 @max-xl:grid @max-xl:h-auto @max-xl:grid-cols-[minmax(0,1fr)_auto] @max-xl:items-center @max-xl:gap-x-2 @max-xl:gap-y-1 @max-xl:px-5 @max-xl:py-3">
              <td className="px-5 font-medium @max-xl:p-0 @max-2xs:col-span-full">
                <button type="button" className="line-clamp-2 min-h-6 rounded-input text-left break-words hover:text-primary"
                  onClick={() => draftId ? onReview(draftId) : onOpenPlan(at)}>
                  {slot ? slot.angle : entry.caption.trim().split('\n')[0] || m.studio.untitled}
                </button>
              </td>
              <td className="px-5 whitespace-nowrap text-text-secondary tabular-nums @max-xl:row-start-2 @max-xl:p-0">
                <time dateTime={new Date(at).toISOString()}>{day.format(at)} · {time.format(at)}</time>
              </td>
              <td className="px-5 @max-xl:row-start-1 @max-xl:p-0 @max-2xs:row-start-3"><StateBadge state={state} /></td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function TextLink({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 rounded-input text-label text-primary hover:text-primary-hover"
    >
      {children}
      <ArrowRight aria-hidden className="size-4" />
    </button>
  )
}
