import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useKeepPage } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { useCliStatus } from '@/features/agent/model-select'
import { StudioModel, useStudioModel } from '@/features/content-studio/studio-model'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { CliProvider } from '../../../../shared/ai-provider'
import { wallTime, wallTimeFormatter, type EditorialEntry } from '../../../../shared/editorial'
import type { NicheBrief } from '../../../../shared/niche'
import {
  upcomingWeeks, weekDays, weekIdeas, weekSlots, type PlanSlot, type PlanSlotInput, type ProposeWeekResult
} from '../../../../shared/plan'
import type { ResearchIdea } from '../../../../shared/research'
import type { StudioError } from '../../../../shared/studio'
import { SlotSummary } from './plan-slot'
import { SlotFields, slotForm, slotInput } from './slot-fields'

const WEEKS = 8

type Source = { brief: NicheBrief | null; ideas: ResearchIdea[] }
type Proposal = { id: number; input: PlanSlotInput; included: boolean }

/** The proposal replaces the controls that had the focus. */
const focusOnMount = (element: HTMLElement | null) => element?.focus()

function ProposalRow({ proposal: { input, included }, source, timeZone, error, editing, disabled, onInclude, onEdit, onChange }: {
  proposal: Proposal; source: Source; timeZone: string; error: StudioError | undefined; editing: boolean; disabled: boolean
  onInclude: (included: boolean) => void; onEdit: (editing: boolean) => void; onChange: (input: PlanSlotInput) => void
}) {
  const { locale, m } = useI18n()
  const { plan, studio } = m
  const t = plan.week
  const [form, setForm] = useState(() => slotForm(input, timeZone))
  const editButton = useRef<HTMLButtonElement>(null)
  // The wall time as it is, in the zone of the slot: only main resolves it to a moment.
  const time = new Intl.DateTimeFormat(intlLocale[locale], { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  const idea = source.ideas.find(({ id }) => id === input.ideaId)

  function toggle(next: boolean): void {
    setForm(slotForm(input, timeZone))
    editButton.current?.focus()
    onEdit(next)
  }

  return (
    <li className="grid gap-3 py-3">
      <div className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" aria-label={t.include(input.angle)} checked={included}
          disabled={disabled || editing} onChange={(event) => onInclude(event.target.checked)} />
        <div className={cn('min-w-0 flex-1 break-words', !included && 'text-text-muted')}>
          <p className="text-label">{time.format(Date.parse(`${input.planned.local}:00Z`))}{input.planned.timeZone !== timeZone && ` (${input.planned.timeZone})`}</p>
          <p className="font-medium">{input.angle}</p>
          <p className="text-caption text-text-muted"><SlotSummary slot={input} /></p>
          {idea && <p className="text-caption text-text-muted">{t.fromIdea(idea.title)}</p>}
        </div>
        <Button ref={editButton} variant="secondary" aria-expanded={editing} disabled={disabled} onClick={() => toggle(!editing)}>{t.edit}</Button>
      </div>
      {error && <p role="alert" className="text-danger">{studio.errors[error]}</p>}
      {editing && (
        <form className="grid gap-4 rounded-input border p-3" onSubmit={(event) => {
          event.preventDefault()
          const next = slotInput(form)
          if (!next) return
          onChange(next)
          editButton.current?.focus()
          onEdit(false)
        }}>
          <SlotFields value={form} onChange={setForm} stored={input} brief={source.brief} ideas={source.ideas} disabled={disabled} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="secondary">{t.apply}</Button>
            <Button variant="ghost" onClick={() => toggle(false)}>{studio.cancel}</Button>
          </div>
        </form>
      )}
    </li>
  )
}

/**
 * YIN-72, part B: Codex or Claude Code proposes the slots still missing in one week. The operator edits them or leaves them
 * out, then adds the rest through the same call as the slot dialog. Until then nothing is saved.
 * Closed (`open` false) it keeps its run and its proposal, and shows a line to open it again.
 */
export function WeekDialog({ workspaceId, open, onOpen, timeZone: calendarTimeZone, slots, entries, onClose, onChanged, onSaved, onOpenStrategy }: {
  workspaceId: string; timeZone: string; slots: PlanSlot[]; entries: EditorialEntry[]
  open: boolean; onOpen: (open: boolean) => void
  /** Ends the run and drops the proposal. */
  onClose: () => void; onChanged: () => void
  /** Every chosen slot is saved. `local` is the time of the first one. */
  onSaved: (count: number, local: string) => void
  onOpenStrategy: () => void
}) {
  const { locale, m } = useI18n()
  const { plan, studio } = m
  const t = plan.week
  const cliStatus = useCliStatus()
  const model = useStudioModel(workspaceId)
  // The proposal keeps the zone it was made in, also if the calendar changes zone meanwhile.
  const [timeZone] = useState(calendarTimeZone)
  const dialog = useRef<HTMLDialogElement>(null)
  const turn = useRef<string | undefined>(undefined)
  const [weeks] = useState(() => upcomingWeeks(wallTime(wallTimeFormatter(timeZone), Date.now()).slice(0, 10), locale === 'it' ? 1 : 0, WEEKS))
  const [start, setStart] = useState(weeks[1]!)
  const [source, setSource] = useState<Source>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [running, setRunning] = useState(false)
  const [outcome, setOutcome] = useState<{ status: Exclude<ProposeWeekResult['status'], 'completed'> | 'error'; provider: CliProvider }>()
  const [proposals, setProposals] = useState<Proposal[]>()
  const [editing, setEditing] = useState<number>()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<{ id: number; error: StudioError }>()

  useEffect(() => {
    if (!open) return
    const element = dialog.current
    element?.showModal()
    return () => { element?.close() }
  }, [open])
  useKeepPage(running || Boolean(proposals?.length))

  const loaded = useEffectEvent((value: Source) => {
    setSource(value)
    // Without a usable brief there is nothing to run, so no model list is loaded.
    if (value.brief && value.brief.decision !== 'no_go') void model.open()
  })
  useEffect(() => {
    let active = true
    void Promise.all([window.socialith.getNicheBrief(workspaceId), window.socialith.listResearchIdeas(workspaceId)])
      .then(([brief, ideas]) => { if (active) loaded({ brief, ideas }) })
      .catch(() => { if (active) setLoadFailed(true) })
    return () => { active = false }
  }, [workspaceId])

  useEffect(() => () => {
    if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {})
    turn.current = undefined
  }, [])

  async function propose(): Promise<void> {
    if (turn.current || !model.choice) return
    const { provider, model: name, effort } = model.choice
    const id = crypto.randomUUID()
    turn.current = id
    setRunning(true)
    setOutcome(undefined)
    try {
      const result = await window.socialith.proposeWeek(id, workspaceId, { start, timeZone, provider, model: name, effort: effort ?? null }, locale)
      if (turn.current !== id) return
      if (result.status === 'completed') setProposals(result.slots.map((input, index) => ({ id: index, input, included: true })))
      else setOutcome({ status: result.status, provider })
    } catch { if (turn.current === id) setOutcome({ status: 'error', provider }) }
    finally { if (turn.current === id) { turn.current = undefined; setRunning(false) } }
  }

  const change = (id: number, values: Partial<Proposal>) =>
    setProposals((current) => current?.map((proposal) => proposal.id === id ? { ...proposal, ...values } : proposal))
  const chosen = proposals?.filter(({ included }) => included) ?? []

  /** One slot at a time. A saved slot leaves the list, so trying again after a failure adds nothing twice. */
  async function save(): Promise<void> {
    if (saving || !chosen.length) return
    setSaving(true)
    setFailed(undefined)
    for (const { id, input } of chosen) {
      const result = await window.socialith.savePlanSlot(workspaceId, null, input).catch(() => ({ ok: false, error: 'operationFailed' }) as const)
      if (!result.ok) {
        setFailed({ id, error: result.error })
        setSaving(false)
        onChanged()
        return
      }
      setProposals((current) => current?.filter((proposal) => proposal.id !== id))
    }
    onSaved(chosen.length, chosen[0]!.input.planned.local)
  }

  const day = new Intl.DateTimeFormat(intlLocale[locale], { timeZone: 'UTC', day: 'numeric', month: 'short' })
  const range = (week: string) => day.formatRange(Date.parse(week), Date.parse(weekDays(week)[6]!))
  const brief = source?.brief
  const outcomeText = outcome && (outcome.status === 'invalid_result' ? t.invalid : outcome.status === 'no_brief' ? plan.noBrief
    : outcome.status === 'no_go' ? t.noGo : cliStatus(outcome.status, outcome.provider))
  const close = <Button variant="ghost" disabled={saving} onClick={onClose}>{studio.cancel}</Button>
  return <>
    {!open && <div className="flex flex-wrap items-center gap-3">
      <p role="status" className="text-sm">{running ? t.running : proposals ? t.ready(range(start)) : outcomeText}</p>
      <Button variant="secondary" onClick={() => onOpen(true)}>{t.reopen}</Button>
    </div>}
    <dialog ref={dialog} aria-labelledby="plan-week-title" onCancel={(event) => {
      event.preventDefault()
      if (saving) return
      if (editing !== undefined) setEditing(undefined)
      else if (running || proposals?.length) onOpen(false)
      else onClose()
    }} className="m-auto max-h-[92dvh] w-[min(48rem,calc(100%-1rem))] overflow-y-auto rounded-dialog border bg-surface p-4 text-text backdrop:bg-black/50 md:p-6">
      <h2 id="plan-week-title" className="text-section-title">{t.title}</h2>
      <p className="mt-1 mb-4 text-text-secondary">{t.hint}</p>
      {loadFailed ? (
        <div className="grid justify-items-start gap-3"><p role="alert" className="text-danger">{studio.errors.operationFailed}</p>{close}</div>
      ) : !source ? <p role="status">{studio.loading}</p> : !brief || brief.decision === 'no_go' ? (
        <div className="space-y-4">
          <p>{brief ? t.noGo : plan.noBrief}</p>
          <div className="flex flex-wrap gap-2"><Button onClick={onOpenStrategy}>{plan.openStrategy}</Button>{close}</div>
        </div>
      ) : proposals ? (
        <div className="grid gap-3">
          <h3 ref={focusOnMount} tabIndex={-1} className="text-card-title outline-none">{t.results(range(start))}</h3>
          {proposals.length > 0 ? <>
            <p className="text-caption text-text-secondary">{t.times(timeZone)}</p>
            <ul className="divide-y border-y">
              {proposals.map((proposal) => (
                <ProposalRow key={proposal.id} proposal={proposal} source={source} timeZone={timeZone}
                  error={failed?.id === proposal.id ? failed.error : undefined} editing={editing === proposal.id}
                  disabled={saving || (editing !== undefined && editing !== proposal.id)}
                  onInclude={(included) => change(proposal.id, { included })} onChange={(input) => change(proposal.id, { input })}
                  onEdit={(open) => { setFailed(undefined); setEditing(open ? proposal.id : undefined) }} />
              ))}
            </ul>
          </> : <p>{t.nothing}</p>}
          <div className="flex flex-wrap gap-2">
            {proposals.length > 0 && <Button disabled={!chosen.length || saving || editing !== undefined} loading={saving} onClick={() => void save()}>{t.add(chosen.length)}</Button>}
            <Button variant="secondary" disabled={saving} onClick={() => { setProposals(undefined); setEditing(undefined); setFailed(undefined) }}>{t.again}</Button>
            {close}
          </div>
        </div>
      ) : (
        <div className="grid gap-4">
          <label className="grid gap-1 text-label sm:max-w-md">{t.week}
            <NativeSelect className="w-full" value={start} disabled={running} onChange={(event) => setStart(event.target.value)}>
              {weeks.map((week, index) => <option key={week} value={week}>{index === 0 ? t.thisWeek(range(week)) : index === 1 ? t.nextWeek(range(week)) : range(week)}</option>)}
            </NativeSelect>
          </label>
          <StudioModel model={model} busy={running} />
          <div className="grid gap-1">
            <p className="text-label">{studio.ai.context}</p>
            <ul className="list-disc space-y-1 break-words pl-5 text-caption text-text-secondary">
              <li>{t.sentBrief(brief.niche)}</li>
              <li>{t.sentIdeas(weekIdeas(source.ideas).length)}</li>
              <li>{t.sentSlots(weekSlots(slots, entries, start, timeZone).length)}</li>
            </ul>
          </div>
          {outcomeText && <p role="status" className="text-sm">{outcomeText}</p>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={running || !model.choice} loading={running} onClick={() => void propose()}>{running ? t.running : t.run}</Button>
            {running ? <>
              <Button variant="secondary" onClick={() => { if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {}) }}>{t.stop}</Button>
              <Button variant="ghost" onClick={() => onOpen(false)}>{t.background}</Button>
            </> : close}
          </div>
        </div>
      )}
    </dialog>
  </>
}
