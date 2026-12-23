import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import type { NicheBrief } from '../../../../shared/niche'
import type { PlanSlot } from '../../../../shared/plan'
import type { ResearchIdea } from '../../../../shared/research'
import type { StudioError, StudioResult } from '../../../../shared/studio'
import { SlotFields, slotForm, slotInput, storedInput } from './slot-fields'

/** Adds or edits one slot of the plan. It approves and publishes nothing. */
export function SlotDialog({ workspaceId, slot, timeZone, onClose, onChanged, onCreateDraft, onReview, onOpenStrategy }: {
  workspaceId: string; slot: PlanSlot | null; timeZone: string
  onClose: () => void; onChanged: () => void
  onCreateDraft: (slot: PlanSlot) => void; onReview: (draftId: string) => void; onOpenStrategy: () => void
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
    void run(() => window.socialith.savePlanSlot(workspaceId, slot?.id ?? null, input), (saved) => { if (thenDraft) onCreateDraft(saved); else onClose() })
  }

  return (
    <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); if (!waiting.current) onClose() }} aria-labelledby="plan-slot-title"
      className="m-auto max-h-[92dvh] w-[min(40rem,calc(100%-1rem))] overflow-y-auto rounded-dialog border bg-surface p-4 text-text backdrop:bg-black/50 md:p-6">
      <h2 id="plan-slot-title" className="text-section-title">{slot ? plan.edit : plan.newSlot}</h2>
      <p className="mt-1 mb-4 text-text-secondary">{plan.hint}</p>
      {source && !source.brief && !slot ? (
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
            <Button type="submit" disabled={busy} loading={busy}>{plan.save}</Button>
            {slot?.draftId
              ? <Button variant="secondary" disabled={busy} onClick={() => onReview(slot.draftId!)}>{m.editorial.openReview}</Button>
              : <Button type="submit" value="draft" variant="secondary" disabled={busy}>{plan.saveAndDraft}</Button>}
            <Button variant="ghost" disabled={busy} onClick={onClose}>{studio.cancel}</Button>
            {slot && !linked && <Button variant="danger" className="ml-auto" disabled={busy}
              onClick={() => void run(() => window.socialith.deletePlanSlot(workspaceId, slot.id, locale), (deleted) => { if (deleted) onClose() })}>{plan.delete}</Button>}
          </div>
        </form>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-danger">{studio.errors[error]}</p>
          <Button variant="secondary" onClick={onClose}>{studio.cancel}</Button>
        </div>
      ) : <p role="status">{studio.loading}</p>}
    </dialog>
  )
}
