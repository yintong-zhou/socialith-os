import { animate, createScope, stagger, utils } from 'animejs'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  FileText,
  Info,
  MessageSquare,
  Plus,
  TrendingUp,
  type LucideIcon
} from 'lucide-react'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { NativeSelect } from '@/components/ui/native-select'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { intlLocale, useI18n } from '@/i18n'
import { animeEase, reducedMotionQuery } from '@/lib/motion'
import { cn } from '@/lib/utils'
import type { ModuleId } from '@/modules'
import { sampleKpis, sampleUpcoming } from '@/sample-data'
import { PerformanceChart } from './performance-chart'

type Navigate = (module: ModuleId) => void

export function OverviewPage({ onNavigate }: { onNavigate: Navigate }) {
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
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-page-title">{o.title}</h1>
            <Badge>
              <Info aria-hidden />
              {o.sampleData}
            </Badge>
          </div>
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
        <NextActions className="xl:col-span-4" onNavigate={onNavigate} />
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
      {cards.map((card) => (
        <Card key={card.label} data-enter>
          <h2 className="text-label text-text-secondary">{card.label}</h2>
          <p className="mt-2 text-kpi tabular-nums">
            <CountUp value={card.value} format={card.format} />
          </p>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-caption text-text-muted">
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

function NextActions({ className, onNavigate }: { className?: string; onNavigate: Navigate }) {
  const { m } = useI18n()
  const a = m.overview.ai
  const items: { icon: LucideIcon; title: string; source: string; action: string; target: ModuleId }[] = [
    { icon: FileText, title: a.reviewDrafts, source: a.reviewDraftsSource, action: a.review, target: 'contentStudio' },
    { icon: TrendingUp, title: a.exploreTrends, source: a.exploreTrendsSource, action: a.explore, target: 'research' },
    { icon: MessageSquare, title: a.approveReplies, source: a.approveRepliesSource, action: a.review, target: 'community' }
  ]

  return (
    <Card className={className}>
      <h2 className="text-card-title">{a.title}</h2>
      <p className="mt-2 text-text-secondary">{a.intro}</p>
      <ul className="mt-4 divide-y border-y">
        {items.map((item) => (
          <li key={item.title} className="flex flex-wrap items-center gap-3 py-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-button border bg-surface-raised text-text-secondary">
              <item.icon aria-hidden className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-text">{item.title}</p>
              <p className="text-caption text-text-muted">{item.source}</p>
            </div>
            <Button variant="secondary" onClick={() => onNavigate(item.target)}>
              {item.action}
            </Button>
          </li>
        ))}
      </ul>
      <TextLink className="mt-4" onClick={() => onNavigate('contentStudio')}>
        {a.viewAll}
      </TextLink>
    </Card>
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
        <h2 className="text-card-title">{u.title}</h2>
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

function TextLink({ className, onClick, children }: { className?: string; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('inline-flex items-center gap-2 rounded-input text-label text-primary hover:text-primary-hover', className)}
    >
      {children}
      <ArrowRight aria-hidden className="size-4" />
    </button>
  )
}
