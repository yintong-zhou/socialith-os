import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { intlLocale, useI18n } from '@/i18n'
import type { SocialAccount } from '../../../../shared/accounts'
import { PERFORMANCE_METRICS, performance, type PerformanceMetric, type PostGroup } from '../../../../shared/performance'
import type { Publication } from '../../../../shared/publications'
import type { ContentFormat, StudioResult } from '../../../../shared/studio'

const PERIODS = [7, 30, 90] as const

/** Mounted once per workspace (keyed), so the numbers of another workspace never show. Without accounts it shows all the posts together. */
export function PerformanceTable({ workspaceId, accounts, refresh, onOpenAnalytics, onOpenAccounts }: {
  workspaceId: string; accounts: SocialAccount[]; refresh: number; onOpenAnalytics: () => void; onOpenAccounts: () => void
}) {
  const { m, locale } = useI18n()
  const t = m.publications
  const p = m.overview.performance
  // `now` is the time of the loading: it decides which posts can still be read.
  const [loaded, setLoaded] = useState<{ result: StudioResult<Publication[]>; now: number }>()
  const [attempt, setAttempt] = useState(0)
  const [account, setAccount] = useState(accounts.length === 1 ? accounts[0]!.id : 'all')
  const [days, setDays] = useState<number>(30)

  useEffect(() => {
    let active = true
    const show = (result: StudioResult<Publication[]>) => { if (active) setLoaded({ result, now: Date.now() }) }
    void window.socialith.listPublications(workspaceId)
      .then((library) => show(library.ok ? { ok: true, value: library.value.publications } : library))
      .catch(() => show({ ok: false, error: 'operationFailed' }))
    return () => { active = false }
  }, [workspaceId, refresh, attempt])

  if (!loaded) return <Skeleton label={m.studio.loading} rows={8} className="[&>div]:h-8" />
  const { result, now } = loaded
  if (!result.ok) return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="alert" className="text-danger">{m.studio.errors[result.error]}</p>
      <Button variant="secondary" onClick={() => { setLoaded(undefined); setAttempt((value) => value + 1) }}>{m.studio.retry}</Button>
    </div>
  )
  if (!result.value.length) return (
    <div className="space-y-3">
      <p>{t.empty}</p>
      <Button variant="secondary" onClick={onOpenAnalytics}>{m.overview.actions.openMetrics}</Button>
    </div>
  )

  const all = account === 'all'
  const { total, groups, boosted, synthetic, unassigned } = performance(result.value, accounts.map(({ id }) => id), all ? null : account, days, now)
  const name = (key: string | null): string => all
    ? key === null ? t.noAccount : `@${accounts.find(({ id }) => id === key)!.handle}`
    : key === null ? p.noFormat : m.studio.formats[key as ContentFormat]
  const columns = [{ ...total, id: 'total', label: !accounts.length ? p.allPosts : all ? t.allAccounts : p.allFormats },
    // Without accounts the only group is the total again.
    ...(accounts.length ? groups : []).map((group) => ({ ...group, id: group.key ?? 'none', label: name(group.key) }))]
  const sources = [...new Set(columns.flatMap(({ metrics }) => Object.values(metrics).flatMap(({ series }) => series.map(({ source }) => source))))]
  const date = new Intl.DateTimeFormat(intlLocale[locale], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const notes = [
    all && p.reachNote, total.pending > 0 && p.pendingNote, boosted > 0 && p.boosted(boosted), synthetic > 0 && p.synthetic(synthetic), !all && unassigned > 0 && p.unassigned(unassigned)
  ].filter((note) => note !== false)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        {accounts.length > 0 && <label className="flex flex-wrap items-center gap-3 text-label">
          {t.account}
          <NativeSelect value={account} onChange={(event) => setAccount(event.target.value)}>
            <option value="all">{t.allAccounts}</option>
            {accounts.map(({ id, handle }) => <option key={id} value={id}>@{handle}</option>)}
          </NativeSelect>
        </label>}
        <label className="flex flex-wrap items-center gap-3 text-label">
          {p.period}
          <NativeSelect value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {PERIODS.map((value) => <option key={value} value={value}>{p.lastDays(value)}</option>)}
          </NativeSelect>
        </label>
        {sources.map((source) => <Badge key={source}>{p.sources[source]}</Badge>)}
      </div>
      {total.posts === 0 ? <p role="status">{p.noPosts}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-left tabular-nums">
            <caption className="sr-only">{p.caption}</caption>
            <thead>
              <tr className="border-b align-top">
                <th scope="col" className="sticky left-0 bg-surface py-2 pr-2 text-caption font-normal text-text-muted">{t.metric}</th>
                {columns.map(({ id, label, readAt }) => (
                  <th key={id} scope="col" className="min-w-28 py-2 pl-3 text-right font-normal">
                    <span className="block text-label">{label}</span>
                    <span className="block text-caption text-text-muted">{readAt === null ? p.noReading : p.lastReading(date.format(readAt))}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b align-top">
                <th scope="row" className="sticky left-0 bg-surface py-2 pr-2 font-normal text-text-secondary">{p.posts}</th>
                {columns.map(({ id, posts, pending }) => (
                  <td key={id} className="py-2 pl-3 text-right">
                    {posts}
                    {pending > 0 && <span className="block text-caption text-text-muted">{p.pending(pending)}</span>}
                  </td>
                ))}
              </tr>
              {PERFORMANCE_METRICS.map((metric) => (
                <tr key={metric} className="border-b align-top last:border-0">
                  <th scope="row" className="sticky left-0 bg-surface py-2 pr-2 font-normal text-text-secondary">{metric === 'reach' ? t.metrics.reach : t.derived[metric]}</th>
                  {columns.map(({ id, ...group }) => (
                    <td key={id} className="py-2 pl-3 text-right"><MetricCell group={group} metric={metric} showSource={sources.length > 1} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {notes.length > 0 && <ul className="space-y-1 text-caption text-text-muted">{notes.map((note) => <li key={note}>{note}</li>)}</ul>}
      {!accounts.length && <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 grow basis-60 text-caption text-text-secondary">{p.withoutAccounts}</p>
        <Button variant="secondary" onClick={onOpenAccounts}>{t.manageAccounts}</Button>
      </div>}
    </div>
  )
}

function MetricCell({ group: { posts, pending, metrics }, metric, showSource }: { group: PostGroup; metric: PerformanceMetric; showSource: boolean }) {
  const { m, locale } = useI18n()
  const p = m.overview.performance
  const summary = metrics[metric]
  if (!summary) return <span className="text-caption text-text-muted">{p.notCombined}</span>
  const percent = metric !== 'engagement' && metric !== 'reach'
  const format = new Intl.NumberFormat(intlLocale[locale], { minimumFractionDigits: percent ? 1 : 0, maximumFractionDigits: 1 })
  return <>
    {summary.series.map(({ source, median, n, estimated }) => (
      <span key={source} className="block">
        {format.format(median)}{percent && '%'}
        <span className="block text-caption text-text-muted">
          {[showSource && p.sources[source], `n ${n}`, estimated && m.publications.qualities.estimated.toLowerCase()].filter(Boolean).join(' · ')}
        </span>
      </span>
    ))}
    {summary.series.length === 0 && <span className="block text-caption text-text-muted">{p.noData}</span>}
    {posts > pending && <span className="block text-caption text-text-muted">{p.missing(summary.missing)}</span>}
  </>
}
