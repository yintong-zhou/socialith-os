import { motion } from 'motion/react'
import {
  createContext, useCallback, useContext, useEffect, useEffectEvent, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction
} from 'react'
import { fade } from '@/lib/motion'
import { nextKept, type Holds } from './next-kept'

const Page = createContext<{ visible: boolean; hold: () => () => void }>({ visible: true, hold: () => () => {} })

/**
 * Tells the page around the caller that it has work an unmount would lose: a run in progress, results not used yet, unsaved edits.
 * A page left in that state stays mounted, hidden, until the operator comes back to it.
 */
export function useKeepPage(working: boolean): void {
  const { hold } = useContext(Page)
  useEffect(() => working ? hold() : undefined, [working, hold])
}

/** Runs when a kept page is shown again, never on mount. What it had loaded can be out of date by then. */
export function usePageShown(onShown: () => void): void {
  const { visible } = useContext(Page)
  const before = useRef(visible)
  const shown = useEffectEvent(onShown)
  useEffect(() => {
    if (visible && !before.current) shown()
    before.current = visible
  }, [visible])
}

function PageSlot({ id, visible, onHolds, children }: {
  id: string; visible: boolean; onHolds: Dispatch<SetStateAction<Holds>>; children: ReactNode
}) {
  const { visible: outerVisible, hold: holdOuter } = useContext(Page)
  const hold = useCallback(() => {
    const add = (count: number) => onHolds((holds) => ({ ...holds, [id]: (holds[id] ?? 0) + count }))
    const releaseOuter = holdOuter()
    add(1)
    return () => { add(-1); releaseOuter() }
  }, [id, onHolds, holdOuter])
  const shown = visible && outerVisible
  const page = useMemo(() => ({ visible: shown, hold }), [shown, hold])
  const element = useRef<HTMLDivElement>(null)
  // Hiding a video or a recording does not stop it.
  useEffect(() => {
    for (const media of element.current?.querySelectorAll<HTMLMediaElement>('video, audio') ?? []) {
      if (!shown) media.pause()
      else if (media.autoplay) void media.play().catch(() => {})
    }
  }, [shown])
  return (
    <Page value={page}>
      <motion.div ref={element} hidden={!visible} initial={fade.initial} animate={visible ? fade.animate : fade.exit} transition={fade.transition}>{children}</motion.div>
    </Page>
  )
}

/**
 * Shows one page at a time. The others are unmounted, so they load fresh data on the next visit, except those left with work in
 * progress (useKeepPage). Not React's <Activity>: hiding runs effect cleanups, and those cancel the AI runs.
 */
export function KeptPages({ active, render }: { active: string; render: (id: string) => ReactNode }) {
  const { visible } = useContext(Page)
  const [current, setCurrent] = useState(active)
  const [kept, setKept] = useState<string[]>([])
  const [holds, setHolds] = useState<Holds>({})
  // Inside a hidden page nothing changes: a page mounted there would be out of date when it is finally shown.
  if (visible && active !== current) {
    setCurrent(active)
    setKept(nextKept(kept, current, active, holds))
  }
  // An inner page can hold a failure that nobody has seen yet.
  useKeepPage(kept.length > 0)
  return [...kept, current].map((id) => <PageSlot key={id} id={id} visible={id === current} onHolds={setHolds}>{render(id)}</PageSlot>)
}
