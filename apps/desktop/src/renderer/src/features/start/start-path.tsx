import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { openSlots, type PlanSlot } from '../../../../shared/plan'
import { startPath, type StartPath as Path, type StartStep } from '../../../../shared/start-path'

/** The steps to the first post, above the pages where they happen. Shows nothing once there is a draft. */
export function StartPath({ workspaceId, refresh, here, onOpen }: {
  workspaceId: string
  /** Changes when a page has saved something that can complete a step. */
  refresh: number
  /** The step of the page around it, which needs no button to get there. */
  here?: StartStep
  /** `slot` is the first empty one of the plan, for the step that makes the post. */
  onOpen: (step: StartStep, slot?: PlanSlot) => void
}) {
  const { m } = useI18n()
  const t = m.start
  const [loaded, setLoaded] = useState<{ workspaceId: string; path: Path | null; slot?: PlanSlot }>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    const { socialith } = window
    void Promise.all([
      socialith.getNicheBrief(workspaceId), socialith.listResearchIdeas(workspaceId), socialith.listPlanSlots(workspaceId),
      socialith.listEditorialCalendar(workspaceId)
    ]).then(([brief, ideas, slots, entries]) => {
      if (!active || !slots.ok || !entries.ok) return
      // The slot of an archived draft is used up: it leaves nothing to open in the last step.
      const open = openSlots(slots.value, entries.value).toSorted((a, b) => a.planned.at - b.planned.at)
      setLoaded({ workspaceId, path: startPath({ brief, ideas, slots: open.length, drafts: entries.value.length }), slot: open[0] })
    }).catch(() => { /* Only a guide: the page below reports what it cannot load. */ })
    return () => { active = false }
  }, [workspaceId, refresh, attempt])
  usePageShown(() => setAttempt((value) => value + 1))

  const path = loaded?.workspaceId === workspaceId ? loaded.path : null
  const current = path?.find(({ state }) => state === 'current')?.step
  if (!path || !current) return null
  const { title, body, action } = t.steps[current]
  return (
    <Card aria-label={t.title} className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-1">
          <h2 className="text-section-title">{t.title}</h2>
          <InfoNote about={t.title}><p>{t.about}</p></InfoNote>
        </div>
        <p className="text-caption text-text-secondary tabular-nums">{t.progress(path.filter(({ state }) => state === 'done').length, path.length)}</p>
      </div>
      <ol className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
        {path.map(({ step, state }, index) => (
          <li key={step} aria-current={state === 'current' ? 'step' : undefined}
            className={cn('flex min-w-0 items-center gap-2 rounded-input border px-3 py-2', state === 'current' ? 'border-primary bg-primary-soft' : 'text-text-secondary')}>
            <span aria-hidden className={cn('grid size-6 shrink-0 place-items-center rounded-full border text-caption tabular-nums',
              state === 'done' && 'border-success text-success', state === 'current' && 'border-primary text-primary')}>
              {state === 'done' ? <Check className="size-3.5" /> : index + 1}
            </span>
            <span className="min-w-0 truncate text-label">{t.steps[step].label}{state === 'done' && <span className="sr-only">: {t.done}</span>}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <p className="font-medium">{title}</p>
          <p className="text-text-secondary">{body}{here === current && ` ${t.here}`}</p>
        </div>
        {/* On the pages of the steps the primary button belongs to the page. */}
        {here !== current && <Button variant={here ? 'secondary' : 'primary'} onClick={() => onOpen(current, loaded?.slot)}>{action}</Button>}
      </div>
    </Card>
  )
}
