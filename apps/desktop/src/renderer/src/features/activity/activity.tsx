import { createContext, useContext, useEffect, useState, type ReactNode, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import type { RunRecord } from '../../../../shared/activity'
import { mergeList, mergeUpdate, type Runs } from './runs'

type Activity = {
  runs: Runs
  /** History of the active workspace and of the local profile. Undefined until loaded, null when loading failed. */
  recent: RunRecord[] | null | undefined
  reload: () => void
  cancelling: readonly string[]
  cancel: (id: string) => void
}

// The default serves the pages outside the shell, where nothing runs.
const ActivityContext = createContext<Activity>({ runs: [], recent: undefined, reload: () => {}, cancelling: [], cancel: () => {} })

export const useActivity = (): Activity => useContext(ActivityContext)

/** Follows every run of the app. Mounted with the unlocked shell, so after a lock or a reload it asks again what runs. */
export function ActivityProvider({ workspaceId, children }: { workspaceId: string | null; children: ReactNode }) {
  const [runs, setRuns] = useState<Runs>([])
  const [history, setHistory] = useState<{ workspaceId: string | null; recent: RunRecord[] | null }>()
  const [attempt, setAttempt] = useState(0)
  const [cancelling, setCancelling] = useState<readonly string[]>([])
  const reload = () => setAttempt((value) => value + 1)

  // Above the list request, because effects run in order: what changes while the list travels is heard.
  useEffect(() => window.socialith.onRunUpdate((run) => {
    setRuns((known) => mergeUpdate(known, run))
    if (run.outcome) setAttempt((value) => value + 1)
  }), [])

  useEffect(() => {
    let current = true
    const requestedAt = Date.now()
    void window.socialith.listRuns(workspaceId).then(({ active, recent }) => {
      if (!current) return
      setRuns((known) => mergeList(known, active, requestedAt))
      setHistory({ workspaceId, recent })
    }).catch(() => { if (current) setHistory({ workspaceId, recent: null }) })
    return () => { current = false }
  }, [workspaceId, attempt])

  function cancel(id: string): void {
    setCancelling((ids) => [...ids, id])
    void window.socialith.cancelRun(id).catch(() => setCancelling((ids) => ids.filter((one) => one !== id)))
  }

  // The history of another workspace never shows, not even while this one loads.
  const recent = history?.workspaceId === workspaceId ? history.recent : undefined
  return <ActivityContext value={{ runs, recent, reload, cancelling, cancel }}>{children}</ActivityContext>
}

/** The time, once per second while something runs and `element` is on screen: kept pages stay mounted, hidden. */
export function useNow(running: boolean, element: RefObject<HTMLElement | null>): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => { if (element.current?.checkVisibility()) setNow(Date.now()) }, 1000)
    return () => clearInterval(timer)
  }, [running, element])
  return now
}

/** `work` names the run where more than one Cancel is on screen. */
export function CancelRun({ id, work }: { id: string; work?: string }) {
  const { m } = useI18n()
  const { runs, cancelling, cancel } = useActivity()
  // Already sent and charged: main waits for the audio, so a button here would promise what it cannot do.
  if (runs.find((run) => run.id === id)?.entries.at(-1)?.step === 'speaking') return null
  const stopping = cancelling.includes(id)
  const text = stopping ? m.activity.cancelling : m.activity.cancel
  return (
    <Button variant="secondary" loading={stopping} disabled={stopping} aria-label={work && `${text} ${work}`} onClick={() => cancel(id)}>{text}</Button>
  )
}
