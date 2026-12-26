import { animate, createScope, stagger, utils } from 'animejs'
import {
  ArrowRight,
  ChartLine,
  PencilLine,
  Plus,
  Send,
  type LucideIcon
} from 'lucide-react'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { intlLocale, useI18n } from '@/i18n'
import { animeEase, reducedMotionQuery } from '@/lib/motion'
import type { ModuleId } from '@/modules'
import { sampleUpcoming } from '@/sample-data'
import { nextActions, type NextAction } from '../../../../shared/next-actions'
import type { StudioResult, StudioWorkspace } from '../../../../shared/studio'
import { PerformanceTable, SampleBadge } from './performance-chart'

type Navigate = (module: ModuleId) => void
type OpenAction = { onNavigate: Navigate; onReview: (draftId: string) => void; onOpenCalendar: (at: number) => void }

export function OverviewPage({ workspace, workspacesLoading, refresh, onNavigate, onOpenAccounts, onReview, onOpenPlan, onOpenCalendar }: {
  workspace?: StudioWorkspace
  /** Shown in place of the next actions while the workspaces are not known yet. */
  workspacesLoading: ReactNode
  refresh: number
  onNavigate: Navigate
  onOpenAccounts: () => void
  onReview: (draftId: string) => void
  /** Opens the editorial plan in Strategy. */
  onOpenPlan: () => void
  /** Opens Publishing on the month of `at`: an overdue post can be in an earlier one. */
  onOpenCalendar: (at: number) => void
}) {
  const { m } = useI18n()
  const o = m.overview
  const root = useRef<HTMLDivElement>(null)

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
          <h1 className="text-page-title">{o.title}</h1>
          <p className="mt-1 text-text-secondary">{o.subtitle}</p>
        </div>
        <Button onClick={() => onNavigate('contentStudio')}>
          <Plus aria-hidden />
          {o.createContent}
        </Button>
      </div>

      <div data-enter className="grid grid-cols-1 gap-5 @5xl:grid-cols-12">
        <Card className="@5xl:col-span-8">
          <h2 className="text-card-title">{o.performance.title}</h2>
          <p className="mt-2 mb-4 text-text-secondary">{o.performance.intro}</p>
          {!workspace ? !workspacesLoading && <p>{o.performance.noWorkspace}</p> : workspace.accounts.length ? (
            <PerformanceTable key={workspace.id} workspaceId={workspace.id} accounts={workspace.accounts} refresh={refresh}
              onOpenAnalytics={() => onNavigate('analytics')} />
          ) : (
            <div className="space-y-3">
              <p>{o.performance.noAccounts}</p>
              <Button variant="secondary" onClick={onOpenAccounts}>{m.publications.manageAccounts}</Button>
            </div>
          )}
        </Card>
        <Card className="@5xl:col-span-4">
          <h2 className="text-card-title">{o.actions.title}</h2>
          <p className="mt-2 mb-4 text-text-secondary">{o.actions.intro}</p>
          {workspace ? <NextActions key={workspace.id} workspaceId={workspace.id} refresh={refresh}
            onNavigate={onNavigate} onReview={onReview} onOpenCalendar={onOpenCalendar} />
            : workspacesLoading || <p>{o.actions.noWorkspace}</p>}
        </Card>
      </div>

      <UpcomingContent onOpenPlan={onOpenPlan} />
    </div>
  )
}

/** Mounted once per workspace (keyed), so the items of another workspace never show. */
function NextActions({ workspaceId, refresh, ...open }: { workspaceId: string; refresh: number } & OpenAction) {
  const { m } = useI18n()
  // Replaced only by a newer answer: a reload keeps the items on screen, and a failed one takes them away.
  const [result, setResult] = useState<StudioResult<NextAction[]>>()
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
    let active = true
    const { socialith } = window
    void Promise.all([socialith.listEditorialCalendar(workspaceId), socialith.listPublications(workspaceId)]).then(([calendar, library]) => {
      if (!active) return
      if (!calendar.ok) setResult(calendar)
      else if (!library.ok) setResult(library)
      else {
        const now = Date.now()
        setResult({ ok: true, value: nextActions(calendar.value, library.value.publications, now, new Date(now).setHours(24, 0, 0, 0)) })
      }
    }).catch(() => { if (active) setResult({ ok: false, error: 'operationFailed' }) })
    return () => { active = false }
  }, [workspaceId, refresh, attempt])

  return <>
    {!result && <Skeleton label={m.studio.loading} className="[&>div]:h-14" />}
    {/* Always mounted, so screen readers announce what replaces the placeholder and later changes. */}
    <div aria-live="polite">
      {result && (!result.ok ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-danger">{m.studio.errors[result.error]}</p>
          <Button variant="secondary" onClick={() => { setResult(undefined); setAttempt((value) => value + 1) }}>{m.studio.retry}</Button>
        </div>
      ) : !result.value.length ? <p>{m.overview.actions.none}</p> : (
        <ul className="divide-y border-y">
          {result.value.map((action) => <ActionRow key={action.kind} action={action} {...open} />)}
        </ul>
      ))}
    </div>
  </>
}

function ActionRow({ action, onNavigate, onReview, onOpenCalendar }: { action: NextAction } & OpenAction) {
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

function UpcomingContent({ onOpenPlan }: { onOpenPlan: () => void }) {
  const { m, locale } = useI18n()
  const u = m.overview.upcoming
  const lang = intlLocale[locale]
  const day = new Intl.DateTimeFormat(lang, { weekday: 'short', month: 'short', day: 'numeric' })
  const time = new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

  return (
    <Card data-enter className="p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-card-title">{u.title}</h2>
          <SampleBadge />
        </div>
        <TextLink onClick={onOpenPlan}>{u.openCalendar}</TextLink>
      </div>
      {/* In a narrow card each post becomes two lines: title and status, then platform and time. */}
      <div>
        <table className="w-full text-left @max-xl:block">
          <thead className="text-caption text-text-muted @max-xl:sr-only">
            <tr className="h-10 border-y">
              <th scope="col" className="px-5 font-normal">{u.platform}</th>
              <th scope="col" className="px-5 font-normal">{u.contentTitle}</th>
              <th scope="col" className="px-5 font-normal">{u.schedule}</th>
              <th scope="col" className="px-5 font-normal">{u.status}</th>
            </tr>
          </thead>
          <tbody className="@max-xl:block @max-xl:border-t">
            {sampleUpcoming.map((post) => {
              const date = new Date(post.scheduledAt)
              return (
                <tr key={post.id} className="h-12 border-b last:border-0 @max-xl:grid @max-xl:h-auto @max-xl:grid-cols-[auto_minmax(0,1fr)_auto] @max-xl:items-center @max-xl:gap-x-2 @max-xl:gap-y-1 @max-xl:px-5 @max-xl:py-3">
                  <td className="px-5 text-text-secondary @max-xl:row-start-2 @max-xl:p-0">{post.platform}</td>
                  <td className="px-5 font-medium @max-xl:col-span-2 @max-xl:row-start-1 @max-xl:p-0 @max-2xs:col-span-full">{post.title}</td>
                  <td className="px-5 text-text-secondary tabular-nums @max-xl:col-span-2 @max-xl:row-start-2 @max-xl:p-0">
                    <time dateTime={post.scheduledAt}>
                      {day.format(date)} · {time.format(date)}
                    </time>
                  </td>
                  <td className="px-5 @max-xl:row-start-1 @max-xl:p-0 @max-2xs:col-span-full @max-2xs:row-start-3">
                    <StatusBadge status={post.status} label={m.status[post.status]} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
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
