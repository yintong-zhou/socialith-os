import { animate, createScope, stagger, utils } from 'animejs'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  ChartLine,
  PencilLine,
  Plus,
  Send,
  type LucideIcon
} from 'lucide-react'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { NativeSelect } from '@/components/ui/native-select'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { intlLocale, useI18n } from '@/i18n'
import { animeEase, reducedMotionQuery } from '@/lib/motion'
import { cn } from '@/lib/utils'
import type { ModuleId } from '@/modules'
import { sampleKpis, sampleUpcoming } from '@/sample-data'
import { nextActions, type NextAction } from '../../../../shared/next-actions'
import type { StudioResult } from '../../../../shared/studio'
import { PerformanceChart, SampleBadge } from './performance-chart'

type Navigate = (module: ModuleId) => void
type OpenAction = { onNavigate: Navigate; onReview: (draftId: string) => void; onOpenCalendar: (at: number) => void }

export function OverviewPage({ workspaceId, workspacesLoading, refresh, onNavigate, onReview, onOpenCalendar }: {
  /** Empty without a workspace. */
  workspaceId: string
  /** Shown in place of the next actions while the workspaces are not known yet. */
  workspacesLoading: ReactNode
  refresh: number
  onNavigate: Navigate
  onReview: (draftId: string) => void
  /** Opens the calendar on the month of `at`: an overdue post can be in an earlier one. */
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
        <div className="flex flex-wrap items-center gap-3">
          <NativeSelect aria-label={o.period} defaultValue="last30" icon={<Calendar />}>
            <option value="last7">{o.periods.last7}</option>
            <option value="last30">{o.periods.last30}</option>
            <option value="last90">{o.periods.last90}</option>
          </NativeSelect>
          <Button onClick={() => onNavigate('contentStudio')}>
            <Plus aria-hidden />
            {o.createContent}
          </Button>
        </div>
      </div>

      <KpiRow />

      <div data-enter className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <PerformanceChart className="xl:col-span-8" />
        <Card className="xl:col-span-4">
          <h2 className="text-card-title">{o.actions.title}</h2>
          <p className="mt-2 mb-4 text-text-secondary">{o.actions.intro}</p>
          {workspaceId ? <NextActions key={workspaceId} workspaceId={workspaceId} refresh={refresh}
            onNavigate={onNavigate} onReview={onReview} onOpenCalendar={onOpenCalendar} />
            : workspacesLoading || <p>{o.actions.noWorkspace}</p>}
        </Card>
      </div>

      <UpcomingContent onNavigate={onNavigate} />
    </div>
  )
}

function KpiRow() {
  const { m, locale } = useI18n()
  const lang = intlLocale[locale]
  const k = sampleKpis
  const signedPercent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'always' })
  const signed = new Intl.NumberFormat(lang, { maximumFractionDigits: 1, signDisplay: 'always' })

  const compact = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 })
  const percent = new Intl.NumberFormat(lang, { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const whole = new Intl.NumberFormat(lang)

  const cards = [
    {
      label: m.overview.kpi.reach,
      value: k.reach.value,
      format: (n: number) => compact.format(n),
      trend: k.reach.deltaRatio,
      delta: signedPercent.format(k.reach.deltaRatio)
    },
    {
      label: m.overview.kpi.engagementRate,
      value: k.engagementRate.value,
      format: (n: number) => percent.format(n / 100),
      trend: k.engagementRate.deltaPoints,
      delta: `${signed.format(k.engagementRate.deltaPoints)} pp`
    },
    {
      label: m.overview.kpi.publishedPosts,
      value: k.publishedPosts.value,
      format: (n: number) => whole.format(Math.round(n)),
      trend: k.publishedPosts.delta,
      delta: signed.format(k.publishedPosts.delta)
    },
    {
      label: m.overview.kpi.newFollowers,
      value: k.newFollowers.value,
      format: (n: number) => whole.format(Math.round(n)),
      trend: k.newFollowers.deltaRatio,
      delta: signedPercent.format(k.newFollowers.deltaRatio)
    }
  ]

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
      <div data-enter className="col-span-full -mb-2 flex"><SampleBadge /></div>
      {cards.map((card) => (
        <Card key={card.label} data-enter>
          <h2 className="text-label text-text-secondary">{card.label}</h2>
          <p className="mt-2 text-kpi tabular-nums">
            <CountUp value={card.value} format={card.format} />
          </p>
          <p className="mt-3 flex flex-col items-start gap-2 text-caption text-text-muted">
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-input px-1.5 py-0.5 font-medium tabular-nums',
                card.trend > 0 && 'bg-success/8 text-success dark:bg-success/12',
                card.trend < 0 && 'bg-danger/8 text-danger dark:bg-danger/12',
                card.trend === 0 && 'bg-surface-raised text-text-secondary'
              )}
            >
              {card.trend > 0 && <ArrowUpRight aria-hidden className="size-3.5" />}
              {card.trend < 0 && <ArrowDownRight aria-hidden className="size-3.5" />}
              {card.delta}
            </span>
            {m.overview.vsPrevious}
          </p>
        </Card>
      ))}
    </div>
  )
}

/** Tweens a figure from 0 once. Reduced motion shows the final value at once. */
function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const reduce = matchMedia(reducedMotionQuery).matches
  const [shown, setShown] = useState(0)

  useEffect(() => {
    if (reduce) return
    const counter = { n: 0 }
    const tween = animate(counter, { n: value, duration: 600, ease: animeEase, onUpdate: () => setShown(counter.n) })
    return () => { tween.revert() }
  }, [value, reduce])

  return format(reduce ? value : shown)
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

  // Always mounted, so screen readers announce what replaces the loading text and later changes.
  return (
    <div aria-live="polite">
      {!result ? <p>{m.studio.loading}</p> : !result.ok ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-danger">{m.studio.errors[result.error]}</p>
          <Button variant="secondary" onClick={() => { setResult(undefined); setAttempt((value) => value + 1) }}>{m.studio.retry}</Button>
        </div>
      ) : !result.value.length ? <p>{m.overview.actions.none}</p> : (
        <ul className="divide-y border-y">
          {result.value.map((action) => <ActionRow key={action.kind} action={action} {...open} />)}
        </ul>
      )}
    </div>
  )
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
        <Button variant="secondary" onClick={open} className="h-auto min-h-10 max-w-full py-2 whitespace-normal">{button}</Button>
      </div>
    </li>
  )
}

function UpcomingContent({ onNavigate }: { onNavigate: Navigate }) {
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
        <TextLink onClick={() => onNavigate('publishing')}>{u.openCalendar}</TextLink>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left">
          <thead className="text-caption text-text-muted">
            <tr className="h-10 border-y">
              <th scope="col" className="px-5 font-normal">{u.platform}</th>
              <th scope="col" className="px-5 font-normal">{u.contentTitle}</th>
              <th scope="col" className="px-5 font-normal">{u.schedule}</th>
              <th scope="col" className="px-5 font-normal">{u.status}</th>
            </tr>
          </thead>
          <tbody>
            {sampleUpcoming.map((post) => {
              const date = new Date(post.scheduledAt)
              return (
                <tr key={post.id} className="h-12 border-b last:border-0">
                  <td className="px-5 text-text-secondary">{post.platform}</td>
                  <td className="px-5 font-medium">{post.title}</td>
                  <td className="px-5 text-text-secondary tabular-nums">
                    <time dateTime={post.scheduledAt}>
                      {day.format(date)} · {time.format(date)}
                    </time>
                  </td>
                  <td className="px-5">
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
