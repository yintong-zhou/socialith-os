import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { RunActivity } from '../../../../shared/activity'
import { CancelRun, useActivity, useNow } from './activity'
import { currentStep, estimateLine, formatDuration, quietFor, sourceLabel, stepGroups } from './runs'

/** Main reports a run as soon as it accepts it. A call that validation refused never appears. */
const APPEAR_MS = 3000

/**
 * Live progress of one AI run or render, with its Cancel button (YIN-78). `runId` is the id the caller sent to main.
 * Shows nothing without an id. After the end it keeps one line with the outcome and the duration, until the caller passes another id:
 * a panel does not repeat that the run was cancelled, only what adds something.
 * `waiting` is false once the caller has its answer: a request refused before a run started has no progress to wait for.
 */
export function RunProgress({ runId, waiting = true }: { runId: string | undefined; waiting?: boolean }) {
  return runId ? <RunPanel key={runId} id={runId} waiting={waiting} /> : null
}

function RunPanel({ id, waiting }: { id: string; waiting: boolean }) {
  const { m, locale } = useI18n()
  const t = m.activity
  const run = useActivity().runs.find((one) => one.id === id)
  const [expected, setExpected] = useState(true)
  const element = useRef<HTMLDivElement>(null)
  const tick = useNow(Boolean(run && !run.outcome), element)

  useEffect(() => {
    const timer = setTimeout(() => setExpected(false), APPEAR_MS)
    return () => clearTimeout(timer)
  }, [])

  // A refused run is explained by the panel that asked for it.
  if (run ? run.outcome === 'refused' : !expected || !waiting) return null
  // The last tick can be older than the last update.
  const now = run?.endedAt ?? Math.max(tick, run?.updatedAt ?? 0)
  const elapsed = run && formatDuration(now - run.startedAt, intlLocale[locale])
  const step = t.steps[currentStep(run?.entries ?? [])]
  return (
    <div ref={element} role="group" aria-label={run ? t.kinds[run.kind] : t.title} className="grid gap-2 rounded-input border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {/* Only the step and the end are announced, not the seconds. */}
        <p role="status" className="min-w-0 grow font-medium">{run?.outcome && elapsed ? t.finished(t.outcomes[run.outcome], elapsed) : step}</p>
        {run && elapsed && !run.outcome && <>
          <span className="text-caption text-text-secondary tabular-nums">{t.elapsed(elapsed)}</span>
          <CancelRun id={id} />
        </>}
      </div>
      {!run?.outcome && <Bar label={step} progress={run?.progress ?? null} />}
      {run && !run.outcome && <TimeNotes run={run} now={now} />}
      {run && (
        <details open={!run.outcome}>
          <summary className="cursor-pointer text-caption text-text-secondary">{t.details}</summary>
          {run.skills && <p className="mt-2 text-caption text-text-secondary">{t.skills(run.skills)}</p>}
          <Steps run={run} now={now} />
        </details>
      )}
    </div>
  )
}

/** A percentage only for slides and frames, which are counted. Nobody knows how far an AI answer is. */
function Bar({ label, progress }: { label: string; progress: RunActivity['progress'] }) {
  const { m, locale } = useI18n()
  const still = useReducedMotion()
  if (!progress) return (
    <div role="progressbar" aria-label={label} className="h-1.5 overflow-hidden rounded-full bg-surface-raised">
      {/* Without motion the whole bar is tinted: a still segment would read as a percentage. */}
      {still ? <div className="h-full bg-primary/40" /> : (
        <motion.div className="h-full w-1/3 rounded-full bg-primary" animate={{ transform: ['translateX(-100%)', 'translateX(300%)'] }}
          transition={{ duration: 1.6, ease: 'easeInOut', repeat: Infinity }} />
      )}
    </div>
  )
  const { done, total } = progress
  const parts = m.activity.parts(done, total)
  const percent = Math.floor(done / total * 100)
  return (
    <div className="flex items-center gap-3">
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={parts}
        className="h-1.5 grow overflow-hidden rounded-full bg-surface-raised">
        <div className="h-full rounded-full bg-primary transition-[width] duration-(--duration-fast) ease-brand" style={{ width: `${percent}%` }} />
      </div>
      <span className="text-caption text-text-secondary tabular-nums">
        {new Intl.NumberFormat(intlLocale[locale], { style: 'percent' }).format(percent / 100)} · {parts}
      </span>
    </div>
  )
}

function TimeNotes({ run, now }: { run: RunActivity; now: number }) {
  const { m, locale } = useI18n()
  const t = m.activity
  const line = estimateLine(run, now)
  const quiet = quietFor(run, now)
  return <>
    {line && <p className="text-caption text-text-muted">
      {line === 'noTypical' ? t.noTypical : t[line](formatDuration(run.typicalMs ?? 0, intlLocale[locale]))}
    </p>}
    {quiet > 0 && <p className="text-caption text-warning">{t.quiet(formatDuration(quiet, intlLocale[locale]))}</p>}
  </>
}

/** Searches and hosts come from the AI: plain text, never a link. While the run goes on, the reversed column keeps the newest step in view. */
function Steps({ run, now }: { run: RunActivity; now: number }) {
  const { m, locale } = useI18n()
  const t = m.activity
  return (
    <div className={cn('mt-2 flex max-h-60 overflow-y-auto text-caption text-text-secondary', run.outcome ? 'flex-col' : 'flex-col-reverse')}>
      <div className="grid gap-3">{stepGroups(run.entries, now).map(({ source, finished, rows }, index) => (
        <div key={index} className="grid min-w-0 gap-1">
          {source && <p className="font-medium break-words text-text">{sourceLabel(m, source)}{finished && ` · ${t.steps.finished}`}</p>}
          <ol className="grid min-w-0 gap-1">
            {rows.map(({ step, ms, found }, row) => (
              <li key={row} className="min-w-0">
                <p className="flex justify-between gap-3"><span>{t.steps[step]}</span>
                  <span className="shrink-0 tabular-nums">{formatDuration(ms, intlLocale[locale])}</span></p>
                {found.length > 0 && <ul className="pl-3 text-text-muted">
                  {found.map(({ kind, text }, item) => <li key={item} className="truncate">{t[kind](text)}</li>)}
                </ul>}
              </li>
            ))}
          </ol>
        </div>
      ))}</div>
    </div>
  )
}
