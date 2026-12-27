import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { intlLocale, useI18n } from '@/i18n'
import { postState, type EditorialEntry } from '../../../../shared/editorial'
import type { NicheBrief } from '../../../../shared/niche'
import type { PlanSlot } from '../../../../shared/plan'
import type { ResearchIdea } from '../../../../shared/research'
import type { StudioError, StudioResult } from '../../../../shared/studio'
import { PublishedBefore, StateBadge } from './plan-slot'
import { SlotFields, slotForm, slotInput, storedInput } from './slot-fields'

/** Adds one slot of the plan, or shows its details, to edit it or take it to Content Studio. It approves and publishes nothing. */
export function SlotDialog({ workspaceId, slot, entry, timeZone, onClose, onChanged, onStudio, onReview, onOpenStrategy }: {
  workspaceId: string; slot: PlanSlot | null; timeZone: string
  /** The draft that fills the slot. */
  entry: EditorialEntry | undefined
  onClose: () => void; onChanged: () => void
  /** Starts the draft of the slot in Content Studio, or opens the one it has. */
  onStudio: (slot: PlanSlot) => void; onReview: (draftId: string) => void; onOpenStrategy: () => void
}) {
  const { locale, m } = useI18n()
  const { plan, studio } = m
  const dialog = useRef<HTMLDialogElement>(null)
  const waiting = useRef(false)
  const [source, setSource] = useState<{ brief: NicheBrief | null; ideas: ResearchIdea[] }>()
  const [error, setError] = useState<StudioError>()
  const [busy, setBusy] = useState(false)
  const stored = slot ? storedInput(slot) : undefined
  const [form, setForm] = useState(() => slotForm(stored, timeZone))
  const [editing, setEditing] = useState(!slot)
  const linked = Boolean(slot?.draftId)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { element?.close() }
  }, [])

  useEffect(() => {
    let active = true
    void Promise.all([window.socialith.getNicheBrief(workspaceId), window.socialith.listResearchIdeas(workspaceId)])
      .then(([brief, ideas]) => { if (active) setSource({ brief, ideas }) })
      .catch(() => { if (active) setError('operationFailed') })
    return () => { active = false }
  }, [workspaceId])

  async function run<T>(action: () => Promise<StudioResult<T>>, done: (value: T) => void): Promise<void> {
    if (waiting.current) return
    waiting.current = true
    setBusy(true)
    setError(undefined)
    try {
      const result = await action()
      if (result.ok) {
        onChanged()
        done(result.value)
      } else setError(result.error)
    } catch {
      setError('operationFailed')
    } finally {
      waiting.current = false
      setBusy(false)
    }
  }

  function save(thenDraft: boolean): void {
    const input = slotInput(form)
    if (!input) return
    void run(() => window.socialith.savePlanSlot(workspaceId, slot?.id ?? null, input), (saved) => { if (thenDraft) onStudio(saved); else onClose() })
  }

  return (
    <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); if (!waiting.current) onClose() }} aria-labelledby="plan-slot-title"
      className="m-auto max-h-[92dvh] w-[min(40rem,calc(100%-1rem))] overflow-y-auto rounded-dialog border bg-surface p-4 text-text backdrop:bg-black/50 md:p-6">
      <h2 id="plan-slot-title" className="text-section-title">{!slot ? plan.newSlot : editing ? plan.edit : plan.slot}</h2>
      {editing && <p className="mt-1 mb-4 text-text-secondary">{plan.hint}</p>}
      {slot && !editing ? (
        <div className="mt-4 grid gap-5">
          <div className="grid justify-items-start gap-2">
            <StateBadge state={entry ? postState(entry) : slot.draftId ? 'draft' : 'empty'} />
            <PublishedBefore value={entry?.publishedBefore ?? null} />
            <p className="break-words text-card-title">{slot.angle}</p>
          </div>
          <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            {([
              [m.editorial.plannedTime, `${new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'full', timeStyle: 'short', timeZone: slot.planned.timeZone }).format(slot.planned.at)} (${slot.planned.timeZone})`],
              [plan.postType, studio.formats[slot.postType]], [plan.pillar, slot.pillar], [plan.recurringFormat, slot.recurringFormat],
              ...(slot.idea ? [[m.research.linkedIdea, slot.idea.title]] : [])
            ]).map(([label, value]) => <div key={label} className="min-w-0">
              <dt className="text-caption text-text-muted">{label}</dt><dd className="break-words">{value}</dd>
            </div>)}
          </dl>
          <p className="text-caption text-text-secondary">{linked ? plan.linkedHint : plan.createHint}</p>
          {error && <p role="alert" className="text-danger">{studio.errors[error]}</p>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => onStudio(slot)}>{linked ? plan.openDraft : plan.createInStudio}</Button>
            {linked && <Button variant="secondary" onClick={() => onReview(slot.draftId!)}>{m.editorial.openReview}</Button>}
            <Button variant="secondary" disabled={busy} onClick={() => { setError(undefined); setEditing(true) }}>{plan.edit}</Button>
            <Button variant="ghost" disabled={busy} onClick={onClose}>{plan.close}</Button>
            {!linked && <Button variant="danger" className="ml-auto" disabled={busy}
              onClick={() => void run(() => window.socialith.deletePlanSlot(workspaceId, slot.id, locale), (deleted) => { if (deleted) onClose() })}>{plan.delete}</Button>}
          </div>
        </div>
      ) : source && !source.brief && !slot ? (
        <div className="space-y-4">
          <p>{plan.noBrief}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onOpenStrategy}>{plan.openStrategy}</Button>
            <Button variant="secondary" onClick={onClose}>{studio.cancel}</Button>
          </div>
        </div>
      ) : source ? (
        <form className="grid gap-4" onSubmit={(event) => {
          event.preventDefault()
          save((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'draft')
        }}>
          <SlotFields value={form} onChange={setForm} stored={stored} brief={source.brief} ideas={source.ideas} disabled={busy} linked={linked} />
          {linked && <p className="text-caption text-text-muted">{plan.linkedHint}</p>}
          {error && <p role="alert" className="text-danger">{studio.errors[error]}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy} loading={busy}>{busy ? studio.saving : plan.save}</Button>
            {!linked && <Button type="submit" value="draft" variant="secondary" disabled={busy}>{plan.saveAndDraft}</Button>}
            <Button variant="ghost" disabled={busy} onClick={() => {
              if (!slot) { onClose(); return }
              setForm(slotForm(stored, timeZone))
              setError(undefined)
              setEditing(false)
            }}>{studio.cancel}</Button>
          </div>
        </form>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-danger">{studio.errors[error]}</p>
          <Button variant="secondary" onClick={onClose}>{studio.cancel}</Button>
        </div>
      ) : <Skeleton label={studio.loading} rows={6} className="[&>div]:h-10" />}
    </dialog>
  )
}
