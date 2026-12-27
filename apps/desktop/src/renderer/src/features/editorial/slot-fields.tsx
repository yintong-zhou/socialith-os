import { useId } from 'react'
import { DateTimeInput } from '@/components/ui/date-time-input'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import { wallTime, wallTimeFormatter } from '../../../../shared/editorial'
import type { NicheBrief } from '../../../../shared/niche'
import { MAX_ANGLE_LENGTH, type PlanSlot, type PlanSlotInput } from '../../../../shared/plan'
import type { ResearchIdea } from '../../../../shared/research'
import { CONTENT_FORMATS } from '../../../../shared/studio'
import { TimeZoneSelect } from './time-zone-select'

/** The fields as the controls hold them: '' where nothing is chosen yet. */
export type SlotForm = { time: string; zone: string; pillar: string; recurringFormat: string; postType: string; angle: string; ideaId: string }

export function storedInput({ planned: { at, timeZone }, pillar, recurringFormat, postType, angle, idea }: PlanSlot): PlanSlotInput {
  return {
    planned: { local: wallTime(wallTimeFormatter(timeZone), at).slice(0, 16), timeZone }, pillar, recurringFormat, postType, angle, ideaId: idea?.id ?? null
  }
}

export function slotForm(input: PlanSlotInput | undefined, timeZone: string): SlotForm {
  if (!input) return { time: '', zone: timeZone, pillar: '', recurringFormat: '', postType: '', angle: '', ideaId: '' }
  const { planned, pillar, recurringFormat, postType, angle, ideaId } = input
  return { time: planned.local, zone: planned.timeZone, pillar, recurringFormat, postType, angle, ideaId: ideaId ?? '' }
}

/** Null while no post type is chosen. Main checks the rest. */
export function slotInput({ time, zone, pillar, recurringFormat, postType, angle, ideaId }: SlotForm): PlanSlotInput | null {
  const type = CONTENT_FORMATS.find((format) => format === postType)
  return type ? { planned: { local: time, timeZone: zone }, pillar, recurringFormat, postType: type, angle, ideaId: ideaId || null } : null
}

/** The brief's values plus the stored one, which may have left the brief since. */
const withStored = (values: string[], stored: string | undefined) => [...new Set(stored ? [stored, ...values] : values)]

/** The fields of one slot, for the slot dialog and for a proposed slot. They are items of the parent's grid. */
export function SlotFields({ value, onChange, stored, brief, ideas, disabled, linked = false }: {
  value: SlotForm; onChange: (value: SlotForm) => void; stored: PlanSlotInput | undefined
  brief: NicheBrief | null; ideas: ResearchIdea[]; disabled: boolean
  /** A slot with a draft: its post type and idea are fixed. */
  linked?: boolean
}) {
  const { m } = useI18n()
  const { plan, studio } = m
  const timeId = useId()
  const pillars = withStored(brief?.pillars ?? [], stored?.pillar)
  const formats = withStored(brief?.formats.map(({ name }) => name) ?? [], stored?.recurringFormat)
  const set = (change: Partial<SlotForm>) => onChange({ ...value, ...change })
  return <>
    <div className="flex flex-wrap items-end gap-3">
      <div className="grid min-w-0 gap-1 text-label">
        <label htmlFor={timeId}>{m.editorial.plannedTime}</label>
        <DateTimeInput id={timeId} required value={value.time} disabled={disabled} onValueChange={(time) => set({ time })} />
      </div>
      <TimeZoneSelect value={value.zone} onChange={(zone) => set({ zone })} disabled={disabled} />
    </div>
    {/* Without a brief there is nothing to choose from. */}
    {(pillars.length > 0 || formats.length > 0) && <div className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-1 text-label">
        {plan.pillar}
        <NativeSelect className="w-full" value={value.pillar} disabled={disabled} onChange={(event) => set({ pillar: event.target.value })}>
          <option value="">{plan.none}</option>
          {pillars.map((pillar) => <option key={pillar} value={pillar}>{pillar}</option>)}
        </NativeSelect>
      </label>
      <label className="grid gap-1 text-label">
        {plan.recurringFormat}
        <NativeSelect className="w-full" value={value.recurringFormat} disabled={disabled} onChange={(event) => set({ recurringFormat: event.target.value })}>
          <option value="">{plan.none}</option>
          {formats.map((name) => <option key={name} value={name}>{name}</option>)}
        </NativeSelect>
      </label>
    </div>}
    <label className="grid gap-1 text-label">
      {plan.angle}
      <Input required maxLength={MAX_ANGLE_LENGTH} placeholder={plan.angleExample} value={value.angle} disabled={disabled}
        onChange={(event) => set({ angle: event.target.value })} />
    </label>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-1 text-label">
        {plan.postType}
        <NativeSelect className="w-full" required value={value.postType} disabled={disabled || linked} onChange={(event) => set({ postType: event.target.value })}>
          <option value="">{plan.choose}</option>
          {CONTENT_FORMATS.map((format) => <option key={format} value={format}>{studio.formats[format]}</option>)}
        </NativeSelect>
      </label>
      <label className="grid gap-1 text-label">
        {plan.idea}
        <NativeSelect className="w-full" value={value.ideaId} disabled={disabled || linked} onChange={(event) => set({ ideaId: event.target.value })}>
          <option value="">{plan.noIdea}</option>
          {ideas.filter(({ id, status }) => status !== 'archived' || id === stored?.ideaId).map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
        </NativeSelect>
      </label>
    </div>
  </>
}
