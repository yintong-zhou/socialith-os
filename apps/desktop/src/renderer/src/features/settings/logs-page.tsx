import { CircleX, Info, RefreshCw, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { usePageShown } from '@/components/layout/kept-pages'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { intlLocale, useI18n } from '@/i18n'
import { logCode, LOG_LEVELS, LOG_SOURCES, MAX_SELECTED_LOGS, type LogLevel, type LogReadResult, type LogSource } from '../../../../shared/logs'
import { LogAdvicePanel } from './log-advice'
import { filterLogs, type LogFilter, type LogRow } from './log-filter'

const levels = {
  info: { icon: Info, variant: 'neutral' }, warning: { icon: TriangleAlert, variant: 'inReview' }, error: { icon: CircleX, variant: 'failed' }
} as const
const noFilter: LogFilter = { level: '', source: '', query: '' }

/** Local application log (YIN-66). Main sends event codes only; the wording comes from the catalogs. */
export function LogsPage({ workspaceId, onOpenAi }: { workspaceId: string; onOpenAi: () => void }) {
  const { locale, m } = useI18n()
  const t = m.logs
  const [log, setLog] = useState<LogReadResult>()
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [filter, setFilter] = useState(noFilter)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => {
    let active = true
    window.socialith.readLogs().then((value) => {
      if (!active) return
      setLog(value)
      setError(false)
      // Entries that were rotated away can no longer be sent. An unreadable log does not say which ones those are.
      if (value.unreadable) return
      const ids = new Set(value.entries.map(({ id }) => id))
      setSelected((current) => new Set([...current].filter((id) => ids.has(id))))
    }, () => { if (active) setError(true) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt])

  const rows = useMemo(() => {
    const time = new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'short', timeStyle: 'medium' })
    return (log?.entries ?? []).map((entry): LogRow => ({
      entry, time: time.format(entry.time), level: t.levels[entry.level], source: t.sources[entry.source], event: t.events[entry.event], code: logCode(entry)
    }))
  }, [log, locale, t])
  const visible = filterLogs(rows, filter)
  const hidden = selected.size - visible.filter(({ entry }) => selected.has(entry.id)).length
  const full = selected.size >= MAX_SELECTED_LOGS

  function refresh(): void {
    setLoading(true)
    setAttempt((value) => value + 1)
  }
  usePageShown(refresh)

  function toggle(id: string, on: boolean): void {
    setSelected((current) => {
      const next = new Set(current)
      if (!on) next.delete(id)
      else if (next.size < MAX_SELECTED_LOGS) next.add(id)
      return next
    })
  }

  return <div className="grid min-w-0 grid-cols-1 gap-5">
    <Card className="grid min-w-0 grid-cols-1 gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 basis-56 gap-1">
          <div className="flex items-center gap-1">
            <h2 className="text-section-title">{t.heading}</h2>
            <InfoNote about={t.heading}><p>{m.notes.measure.settings.logs}</p></InfoNote>
          </div>
          <p className="text-sm text-text-secondary">{t.intro}</p>
        </div>
        <Button variant="secondary" loading={loading} disabled={loading} onClick={refresh}>
          {!loading && <RefreshCw aria-hidden />}{loading ? t.loading : t.refresh}
        </Button>
      </div>
      {!log && loading && <Skeleton label={t.loading} rows={8} className="[&>div]:h-8" />}
      {error && <p role="alert" className="text-sm text-danger">{t.error}</p>}
      {log?.unreadable && <p role="alert" className="text-sm text-warning">{log.entries.length ? t.partlyUnreadable : t.unreadable}</p>}
      {log && !log.unreadable && log.entries.length === 0 && <p role="status" className="text-sm text-text-secondary">{t.empty}</p>}
      {rows.length > 0 && <>
        <div role="search" className="grid gap-3 @md:grid-cols-[minmax(0,1fr)_auto_auto]">
          <label className="grid gap-1 text-label">{t.search}
            <Input type="search" maxLength={200} value={filter.query} onChange={(event) => setFilter({ ...filter, query: event.target.value })} />
          </label>
          <label className="grid gap-1 text-label">{t.level}
            <NativeSelect value={filter.level} onChange={(event) => setFilter({ ...filter, level: event.target.value as LogLevel | '' })}>
              <option value="">{t.all}</option>
              {LOG_LEVELS.map((level) => <option key={level} value={level}>{t.levels[level]}</option>)}
            </NativeSelect>
          </label>
          <label className="grid gap-1 text-label">{t.source}
            <NativeSelect value={filter.source} onChange={(event) => setFilter({ ...filter, source: event.target.value as LogSource | '' })}>
              <option value="">{t.all}</option>
              {LOG_SOURCES.map((source) => <option key={source} value={source}>{t.sources[source]}</option>)}
            </NativeSelect>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p role="status" className="text-sm text-text-secondary">
            {t.shown(visible.length, rows.length)} · {t.selected(selected.size, hidden)}{full && ` · ${t.full(MAX_SELECTED_LOGS)}`}
          </p>
          <Button variant="ghost" disabled={selected.size === 0} onClick={() => setSelected(new Set())}>{t.clearSelection}</Button>
        </div>
        {visible.length === 0
          ? <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-text-secondary">{t.noMatch}</p>
            <Button variant="secondary" onClick={() => setFilter(noFilter)}>{t.clearFilters}</Button>
          </div>
          : <div className="max-h-[30rem] overflow-auto overscroll-contain rounded-input border">
            <table className="w-full text-left text-sm @max-xl:block">
              <caption className="sr-only">{t.table}</caption>
              <thead className="sticky top-0 bg-surface-raised @max-xl:sr-only">
                <tr>
                  <th scope="col" className="p-2"><span className="sr-only">{t.select}</span></th>
                  {[t.time, t.level, t.source, t.event].map((title) => <th key={title} scope="col" className="p-2 text-label">{title}</th>)}
                </tr>
              </thead>
              <tbody className="@max-xl:block">{visible.map(({ entry, time, level, source, event, code }) => {
                const { icon: Icon, variant } = levels[entry.level]
                const checked = selected.has(entry.id)
                return (
                  <tr key={entry.id} className="border-t align-top first:border-t-0 @max-xl:grid @max-xl:grid-cols-[auto_auto_minmax(0,1fr)] @max-xl:items-center @max-xl:gap-x-2 @max-xl:gap-y-1 @max-xl:px-2 @max-xl:py-3">
                    <td className="p-2 @max-xl:p-0">
                      <input type="checkbox" className="mt-0.5 block size-4 accent-primary" aria-label={t.selectEntry(event, time)} checked={checked}
                        disabled={full && !checked} onChange={(change) => toggle(entry.id, change.target.checked)} />
                    </td>
                    <td className="p-2 whitespace-nowrap tabular-nums text-text-secondary @max-xl:col-span-2 @max-xl:col-start-2 @max-xl:row-start-3 @max-xl:p-0 @max-xl:text-caption">{time}</td>
                    <td className="p-2 @max-xl:p-0"><Badge variant={variant}><Icon aria-hidden />{level}</Badge></td>
                    <td className="p-2 whitespace-nowrap @max-xl:p-0">{source}</td>
                    <td className="p-2 @max-xl:col-span-2 @max-xl:col-start-2 @max-xl:p-0">{event}<span className="block font-mono text-caption break-words text-text-secondary">{code}</span></td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>}
      </>}
    </Card>
    {/* Kept without rows too: unmounting it cancels a running request and loses the answer. */}
    {log && <LogAdvicePanel ids={[...selected]} workspaceId={workspaceId} onOpenAi={onOpenAi} />}
  </div>
}
