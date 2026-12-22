import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DateTimeInput } from '@/components/ui/date-time-input'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import { wallTime, wallTimeFormatter } from '../../../../shared/editorial'
import type { NicheBrief } from '../../../../shared/niche'
import { MAX_ANGLE_LENGTH, type PlanSlot } from '../../../../shared/plan'
import type { ResearchIdea } from '../../../../shared/research'
import { CONTENT_FORMATS, type StudioError, type StudioResult } from '../../../../shared/studio'
import { TimeZoneSelect } from './time-zone-select'

/** The brief's values plus the stored one, which may have left the brief since. */
const withStored = (values: string[], stored: string | undefined) => [...new Set(stored ? [stored, ...values] : values)]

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
  const timeId = useId()
  const [source, setSource] = useState<{ brief: NicheBrief | null; ideas: ResearchIdea[] }>()
  const [error, setError] = useState<StudioError>()
  const [busy, setBusy] = useState(false)
  const [zone, setZone] = useState(slot?.planned.timeZone ?? timeZone)
  const [time, setTime] = useState(slot ? wallTime(wallTimeFormatter(slot.planned.timeZone), slot.planned.at).slice(0, 16) : '')
  const [pillar, setPillar] = useState(slot?.pillar ?? '')
  const [recurringFormat, setRecurringFormat] = useState(slot?.recurringFormat ?? '')
  const [postType, setPostType] = useState<string>(slot?.postType ?? '')
  const [angle, setAngle] = useState(slot?.angle ?? '')
  const [ideaId, setIdeaId] = useState(slot?.idea?.id ?? '')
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
    const type = CONTENT_FORMATS.find((format) => format === postType)
    if (!type) return
    void run(() => window.socialith.savePlanSlot(workspaceId, slot?.id ?? null, {
      planned: { local: time, timeZone: zone }, pillar, recurringFormat, postType: type, angle, ideaId: ideaId || null
    }), (saved) => { if (thenDraft) onCreateDraft(saved); else onClose() })
  }

  const ideas = source?.ideas.filter(({ id, status }) => status !== 'archived' || id === slot?.idea?.id) ?? []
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
          <div className="flex flex-wrap items-end gap-3">
            <div className="grid min-w-0 gap-1 text-label">
              <label htmlFor={timeId}>{m.editorial.plannedTime}</label>
              <DateTimeInput id={timeId} required value={time} disabled={busy} onValueChange={setTime} />
            </div>
            <TimeZoneSelect value={zone} onChange={setZone} disabled={busy} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-label">
              {plan.pillar}
              <NativeSelect className="w-full" required value={pillar} disabled={busy} onChange={(event) => setPillar(event.target.value)}>
                <option value="">{plan.choose}</option>
                {withStored(source.brief?.pillars ?? [], slot?.pillar).map((value) => <option key={value} value={value}>{value}</option>)}
              </NativeSelect>
            </label>
            <label className="grid gap-1 text-label">
              {plan.recurringFormat}
              <NativeSelect className="w-full" required value={recurringFormat} disabled={busy} onChange={(event) => setRecurringFormat(event.target.value)}>
                <option value="">{plan.choose}</option>
                {withStored(source.brief?.formats.map(({ name }) => name) ?? [], slot?.recurringFormat)
                  .map((value) => <option key={value} value={value}>{value}</option>)}
              </NativeSelect>
            </label>
          </div>
          <label className="grid gap-1 text-label">
            {plan.angle}
            <Input required maxLength={MAX_ANGLE_LENGTH} placeholder={plan.angleExample} value={angle} disabled={busy}
              onChange={(event) => setAngle(event.target.value)} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-label">
              {plan.postType}
              <NativeSelect className="w-full" required value={postType} disabled={busy || linked} onChange={(event) => setPostType(event.target.value)}>
                <option value="">{plan.choose}</option>
                {CONTENT_FORMATS.map((format) => <option key={format} value={format}>{studio.formats[format]}</option>)}
              </NativeSelect>
            </label>
            <label className="grid gap-1 text-label">
              {plan.idea}
              <NativeSelect className="w-full" value={ideaId} disabled={busy || linked} onChange={(event) => setIdeaId(event.target.value)}>
                <option value="">{plan.noIdea}</option>
                {ideas.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
              </NativeSelect>
            </label>
          </div>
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
