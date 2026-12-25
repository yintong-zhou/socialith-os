import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { NativeSelect } from '@/components/ui/native-select'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { SocialAccount } from '../../../../shared/accounts'
import {
  deriveMetrics, METRICS, SNAPSHOT_WINDOWS, snapshotRange,
  type Derived, type DerivedMetrics, type MetricSnapshot, type MetricValue, type Publication, type SnapshotInput, type SnapshotWindow
} from '../../../../shared/publications'
import { SnapshotForm } from './snapshot-form'

const derivedKeys = ['engagement', 'engagementRate', 'saveRate', 'shareRate', 'followRate'] as const satisfies readonly (keyof DerivedMetrics)[]

function Missing({ reason }: { reason: string }) {
  const { m: { publications: t } } = useI18n()
  return <span className="text-caption wrap-anywhere text-text-muted">{t.missing}<span className="block">{reason}</span></span>
}

function ValueCell({ item }: { item: MetricValue }) {
  const { locale, m: { publications: t } } = useI18n()
  if (item.quality === 'missing') return <Missing reason={t.reasons[item.reason]} />
  return <>
    {new Intl.NumberFormat(intlLocale[locale]).format(item.value)}
    {item.quality === 'estimated' && <span className="block text-caption text-text-muted">{t.qualities.estimated}</span>}
  </>
}

function DerivedCell({ item, percent }: { item: Derived; percent: boolean }) {
  const { locale, m: { publications: t } } = useI18n()
  if ('missing' in item) return <Missing reason={t.derivedMissing[item.missing]} />
  const format = new Intl.NumberFormat(intlLocale[locale], { minimumFractionDigits: percent ? 1 : 0, maximumFractionDigits: percent ? 1 : 0 })
  return <>
    {format.format(item.value)}{percent && '%'}
    {item.quality === 'estimated' && <span className="block text-caption text-text-muted">{t.qualities.estimated}</span>}
  </>
}

const rowClass = 'h-10 border-b @max-lg:grid @max-lg:h-auto @max-lg:grid-cols-3 @max-lg:gap-x-3 @max-lg:py-2'

function MetricsTable({ publication, now, disabled, onEdit }: {
  publication: Publication; now: number; disabled: boolean; onEdit: (window: SnapshotWindow) => void
}) {
  const { locale, m: { publications: t } } = useI18n()
  const { snapshots, publishedAt, timeZone } = publication
  const date = new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'short', timeStyle: 'short', timeZone })
  const current = SNAPSHOT_WINDOWS.map((window) => ({ window, snapshot: snapshots[window][0] }))
  const recorded = current.some(({ snapshot }) => snapshot)
  const derived = current.map(({ snapshot }) => snapshot && deriveMetrics(snapshot.metrics))
  return (
    <div>
      {/* In a narrow card the metric name takes its own line, so the three windows stay side by side. */}
      <table className="w-full table-fixed text-left tabular-nums @max-lg:block">
        <caption className="sr-only">{t.tableCaption}</caption>
        <thead className="@max-lg:block">
          <tr className="border-b align-top @max-lg:grid @max-lg:grid-cols-3 @max-lg:gap-x-3">
            <th scope="col" className="py-2 text-caption @max-lg:sr-only font-normal text-text-muted">{t.metric}</th>
            {current.map(({ window, snapshot }) => {
              const { from, to } = snapshotRange(window, publishedAt)
              const state = snapshot ? (snapshot.readAt === null ? t.missedState : t.readOn(date.format(snapshot.readAt)))
                : now < from ? t.opens(date.format(from)) : now <= to ? t.closes(date.format(to)) : t.closed(date.format(to))
              return (
                <th key={window} scope="col" className="py-2 pl-3 text-right font-normal @max-lg:pl-0 @max-lg:text-left">
                  <span className="block text-label">{t.windows[window]}</span>
                  <span className="block text-caption text-text-muted">{state}</span>
                  {now >= from && <Button variant={snapshot || now > to ? 'ghost' : 'primary'} className="mt-1 min-h-8 px-2 @max-lg:-ml-2 @max-lg:text-left" disabled={disabled}
                    aria-label={`${snapshot ? t.correct : t.enter} · ${t.windows[window]}`} onClick={() => onEdit(window)}>
                    {snapshot ? t.correct : t.enter}
                  </Button>}
                </th>
              )
            })}
          </tr>
        </thead>
        {recorded && <tbody className="@max-lg:block">
          {METRICS.map((metric) => (
            <tr key={metric} className={rowClass}>
              <th scope="row" className="font-normal text-text-secondary @max-lg:col-span-full">{t.metrics[metric]}</th>
              {current.map(({ window, snapshot }) => <td key={window} className="pl-3 text-right @max-lg:pl-0 @max-lg:text-left">{snapshot && <ValueCell item={snapshot.metrics[metric]} />}</td>)}
            </tr>
          ))}
          {derivedKeys.map((key) => (
            <tr key={key} className={cn(rowClass, 'last:border-0')}>
              <th scope="row" className="font-normal text-text-secondary @max-lg:col-span-full">{t.derived[key]}</th>
              {derived.map((values, index) => <td key={SNAPSHOT_WINDOWS[index]} className="pl-3 text-right @max-lg:pl-0 @max-lg:text-left">
                {values && <DerivedCell item={values[key]} percent={key !== 'engagement'} />}
              </td>)}
            </tr>
          ))}
        </tbody>}
      </table>
    </div>
  )
}

/** Notes, and the values that later corrections replaced. */
function History({ snapshots, timeZone }: { snapshots: Publication['snapshots']; timeZone: string }) {
  const { locale, m: { publications: t } } = useI18n()
  const date = new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'short', timeStyle: 'short', timeZone })
  const summary = ({ metrics }: MetricSnapshot) => METRICS.map((metric) => {
    const item = metrics[metric]
    return `${t.metrics[metric]}: ${item.quality === 'missing' ? t.missing.toLowerCase() : item.value}`
  }).join(' · ')
  const items = SNAPSHOT_WINDOWS.flatMap((window) => snapshots[window].map((snapshot, index) => ({ window, snapshot, replaced: index > 0 })))
    .filter(({ snapshot, replaced }) => replaced || snapshot.note)
  if (!items.length) return null
  return (
    <details>
      <summary className="cursor-pointer text-label">{t.history}</summary>
      <ul className="mt-2 divide-y text-caption">
        {items.map(({ window, snapshot, replaced }) => (
          <li key={snapshot.id} className="py-2">
            <p className="text-text-secondary">{t.windows[window]} · {replaced ? t.replaced : t.current} · {t.savedOn(date.format(snapshot.savedAt))}</p>
            {replaced && <p>{summary(snapshot)}</p>}
            {snapshot.note && <p className="whitespace-pre-wrap break-words">{snapshot.note}</p>}
          </li>
        ))}
      </ul>
    </details>
  )
}

export function PublicationCard({ publication, accounts, now, busy, error, onSnapshot, onAccount, onBoosted, onRemove }: {
  publication: Publication; accounts: SocialAccount[]; now: number; busy: boolean; error?: string
  /** Resolves to true when the snapshot was saved. */
  onSnapshot: (input: SnapshotInput) => Promise<boolean>
  onAccount: (accountId: string | null) => void; onBoosted: (boosted: boolean) => void; onRemove: () => void
}) {
  const { locale, m } = useI18n()
  const t = m.publications
  const [editing, setEditing] = useState<SnapshotWindow>()
  const [confirming, setConfirming] = useState(false)
  const { snapshots, timeZone, format } = publication
  const published = new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(publication.publishedAt)
  const empty = SNAPSHOT_WINDOWS.every((window) => snapshots[window].length === 0)
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-card-title">{publication.caption.trim().split('\n')[0] || m.studio.untitled}</h2>
          <p className="text-text-secondary">{t.publishedOn(published, timeZone)} · {m.studio.version(publication.revision)}</p>
          <p className="break-all text-caption text-text-muted select-text">{publication.permalink}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {accounts.length > 0 && <NativeSelect aria-label={t.account} value={publication.accountId ?? ''} disabled={busy}
            onChange={(event) => onAccount(event.target.value || null)}>
            <option value="">{t.noAccount}</option>
            {accounts.map(({ id, handle }) => <option key={id} value={id}>@{handle}</option>)}
          </NativeSelect>}
          {format && <Badge>{m.studio.formats[format]}</Badge>}
          <label className="flex items-center gap-2 text-label">
            <input type="checkbox" className="size-4 accent-primary" checked={publication.boosted} disabled={busy} onChange={(event) => onBoosted(event.target.checked)} />
            {t.boosted}
          </label>
          {empty && (confirming ? <>
            <Button variant="danger" disabled={busy} onClick={onRemove}>{t.confirmRemove}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>{t.cancel}</Button>
          </> : <Button variant="ghost" disabled={busy} onClick={() => setConfirming(true)}>{t.remove}</Button>)}
        </div>
      </div>
      <MetricsTable publication={publication} now={now} disabled={busy} onEdit={setEditing} />
      {editing && <SnapshotForm key={editing} publication={publication} window={editing} now={now} busy={busy} onCancel={() => setEditing(undefined)}
        onSubmit={(input) => void onSnapshot(input).then((saved) => { if (saved) setEditing(undefined) })} />}
      {error && <p role="alert" className="text-danger">{error}</p>}
      <History snapshots={snapshots} timeZone={timeZone} />
    </Card>
  )
}
