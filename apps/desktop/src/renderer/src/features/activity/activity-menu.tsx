import { Activity, LoaderCircle } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { InfoNote } from '@/components/ui/info-note'
import { Skeleton } from '@/components/ui/skeleton'
import { intlLocale, useI18n } from '@/i18n'
import { place } from '@/lib/place'
import type { RunActivity } from '../../../../shared/activity'
import type { StudioWorkspace } from '../../../../shared/studio'
import { CancelRun, useActivity, useNow } from './activity'
import { activeRuns, currentStep, formatDuration, sourceLabel } from './runs'

/** Topbar button with everything that runs, in any workspace, and the recent history of the active one. */
export function ActivityMenu({ workspaces }: { workspaces: readonly StudioWorkspace[] }) {
  const { m } = useI18n()
  const t = m.activity
  const { runs, reload } = useActivity()
  const running = activeRuns(runs)
  const menuId = useId()
  const anchor = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const label = running.length ? `${t.title}: ${t.running(running.length)}` : t.title

  // The box always fits below the button, so only the window can move it.
  useLayoutEffect(() => {
    if (!open) return
    const move = (): void => { if (menu.current && anchor.current) place(menu.current, anchor.current) }
    move()
    window.addEventListener('resize', move)
    return () => window.removeEventListener('resize', move)
  }, [open])

  function toggled(next: boolean): void {
    setOpen(next)
    if (next) reload()
  }

  return <>
    <Button ref={anchor} variant="icon" popoverTarget={menuId} aria-label={label} title={label}>
      {running.length ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Activity aria-hidden />}
    </Button>
    <div ref={menu} id={menuId} popover="auto" role="dialog" aria-label={t.title} className="floating max-h-[70dvh] w-96 max-w-[calc(100vw-16px)]"
      onToggle={(event) => toggled(event.newState === 'open')}>
      {open && (
        <div className="grid grid-cols-1 gap-4 text-sm">
          <section className="grid grid-cols-1 gap-2">
            <div className="flex items-center gap-1">
              <h2 className="text-label">{t.runningNow}</h2>
              <InfoNote about={t.runningNow}><p>{m.notes.measure.activity}</p></InfoNote>
            </div>
            {running.length ? <RunningList runs={running} workspaces={workspaces} /> : <p className="text-text-secondary">{t.nothingRunning}</p>}
          </section>
          <section className="grid grid-cols-1 gap-2">
            <h2 className="text-label">{t.recent}</h2>
            <RecentList />
          </section>
          <p className="text-caption text-text-muted">{t.historyHint}</p>
        </div>
      )}
    </div>
  </>
}

function RunningList({ runs, workspaces }: { runs: readonly RunActivity[]; workspaces: readonly StudioWorkspace[] }) {
  const { m, locale } = useI18n()
  const t = m.activity
  const list = useRef<HTMLUListElement>(null)
  const now = useNow(true, list)
  return (
    <ul ref={list} className="divide-y border-y">
      {runs.map(({ id, kind, workspaceId, entries, startedAt, updatedAt }) => (
        <li key={id} className="flex items-center gap-3 py-2">
          <div className="min-w-0 grow">
            <p className="truncate font-medium">{t.kinds[kind]}</p>
            <p className="truncate text-caption text-text-secondary">
              {workspaceId ? workspaces.find((workspace) => workspace.id === workspaceId)?.name : t.profileWork}
            </p>
            <p className="text-caption text-text-secondary">
              {t.steps[currentStep(entries)]} · <span className="tabular-nums">
                {t.elapsed(formatDuration(Math.max(now, updatedAt) - startedAt, intlLocale[locale]))}
              </span>
            </p>
          </div>
          <CancelRun id={id} work={t.kinds[kind]} />
        </li>
      ))}
    </ul>
  )
}

function RecentList() {
  const { m, locale } = useI18n()
  const t = m.activity
  const { recent, reload } = useActivity()
  const date = new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'short', timeStyle: 'short' })
  // The menu has the colour of the skeleton blocks.
  if (recent === undefined) return <Skeleton label={m.studio.loading} className="[&>div]:bg-border" />
  if (recent === null) return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="alert" className="text-danger">{t.loadError}</p>
      <Button variant="secondary" onClick={reload}>{m.studio.retry}</Button>
    </div>
  )
  if (!recent.length) return <p className="text-text-secondary">{t.noHistory}</p>
  return (
    <ul className="divide-y border-y">
      {recent.map(({ id, kind, provider, model, skills, outcome, durationMs, startedAt }) => (
        <li key={id} className="py-2">
          <p className="flex justify-between gap-3">
            <span className="min-w-0 truncate font-medium">{t.kinds[kind]}</span>
            <time dateTime={new Date(startedAt).toISOString()} className="shrink-0 text-caption text-text-muted tabular-nums">{date.format(startedAt)}</time>
          </p>
          {provider && <p className="truncate text-caption text-text-secondary">{sourceLabel(m, { provider, model })}</p>}
          {skills && <p className="text-caption break-words text-text-secondary">{t.skills(skills)}</p>}
          <p className="text-caption text-text-secondary">{t.finished(t.outcomes[outcome], formatDuration(durationMs, intlLocale[locale]))}</p>
        </li>
      ))}
    </ul>
  )
}
