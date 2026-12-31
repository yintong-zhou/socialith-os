import { Check, Sparkles } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useKeepPage, usePageShown } from '@/components/layout/kept-pages'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { Input, controlClass } from '@/components/ui/input'
import { useActivity } from '@/features/activity/activity'
import { RunProgress } from '@/features/activity/run-progress'
import { useChoiceLabel } from '@/features/agent/model-select'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { sectionChoice, type AiDefaults } from '../../../../shared/ai-defaults'
import type { ProviderId } from '../../../../shared/ai-provider'
import type { Comparison } from '../../../../shared/competitors'
import { NICHE_GOALS, NICHE_LIMITS } from '../../../../shared/niche'
import { useCost, useOutcome } from './ai-panel'
import { MAX_NICHE } from './brief-editor'
import { BriefView, TermNote } from './brief-view'
import {
  createStrategy, guidedProviders, missingProviders, type Answers, type GuidedFailure, type GuidedProposal, type GuidedStep, type SimilarProfiles
} from './guided'
import { AssessmentView } from './niche-ui'

/** One click on the button. `ids` are the calls it made so far, the current one last. */
type Chain = { ids: string[]; step?: GuidedStep; cancelled?: boolean }

/** Stops the current call and keeps the next one from starting. */
function stop(chain: Chain | undefined): void {
  if (!chain || chain.cancelled) return
  chain.cancelled = true
  const id = chain.ids.at(-1)
  if (id) void (chain.step === 'write' ? window.socialith.cancelNicheSuggestion(id) : window.socialith.cancelAgentTurn(id)).catch(() => {})
}

/** What the search found, also when it found nothing. */
function useProfilesText(): (similar: SimilarProfiles) => string {
  const { m } = useI18n()
  const t = m.notes.strategy.guided
  return (similar) => similar.comparison ? t.found(similar.comparison.competitors.length) : t.notFound[similar.reason]
}

function Proposal({ proposal, replacesOwn, saving, saveFailed, onSave, onEdit, onDiscard }: {
  proposal: GuidedProposal; replacesOwn: boolean; saving: boolean; saveFailed: boolean; onSave: () => void; onEdit: () => void; onDiscard: () => void
}) {
  const { m } = useI18n()
  const t = m.notes.strategy.guided
  const describe = useChoiceLabel()
  const cost = useCost()
  const profiles = useProfilesText()
  const { author: { brief, assessment, choice, costUsd }, similar } = proposal
  return <>
    <BriefView brief={brief} />
    <div className="grid gap-1 text-sm break-words text-text-secondary">
      <p>{profiles(similar)}</p>
      <p>{describe(choice.provider === 'openrouter' ? choice : { ...choice, effort: choice.effort ?? null })} · {cost(choice.provider, costUsd)}</p>
    </div>
    {assessment && <details>
      <summary className="cursor-pointer text-label">{t.assessment}</summary>
      <div className="mt-2"><AssessmentView assessment={assessment} /></div>
    </details>}
    <div className="grid gap-3 border-t pt-4">
      {replacesOwn && <p className="text-sm text-warning">{t.replacesOwn}</p>}
      {saveFailed && <p role="alert" className="text-sm text-danger">{t.saveError}</p>}
      <div className="flex flex-wrap gap-2">
        <Button loading={saving} disabled={saving} onClick={onSave}>{saving ? m.strategy.editor.saving : t.save}</Button>
        <Button variant="secondary" disabled={saving} onClick={onEdit}>{t.edit}</Button>
        <Button variant="ghost" disabled={saving} onClick={onDiscard}>{t.discard}</Button>
      </div>
    </div>
  </>
}

/**
 * The first strategy of a workspace: three questions, then the AI looks for similar profiles and writes a proposal. The proposal
 * lives here until the operator saves it, edits it or discards it.
 */
export function GuidedStart({ workspaceId, replacesOwn, saving, saveFailed, focused, onWork, onComparison, onSave, onEdit, onWriteByHand, onOpenAi }: {
  workspaceId: string
  /** The editor holds a strategy written by hand and not saved. */
  replacesOwn: boolean
  saving: boolean; saveFailed: boolean; focused: boolean
  /** True while a run is in progress or its proposal waits: this must then stay mounted. */
  onWork: (working: boolean) => void
  /** Main has saved a new search in the workspace. */
  onComparison: (comparison: Comparison) => void
  /** False when the proposal went to the editor instead. */
  onSave: (proposal: GuidedProposal) => boolean
  onEdit: (proposal: GuidedProposal) => void
  onWriteByHand: (answers: Answers) => void; onOpenAi: () => void
}) {
  const { locale, m } = useI18n()
  const t = m.notes.strategy.guided
  const describe = useChoiceLabel()
  const outcome = useOutcome()
  const profiles = useProfilesText()
  const { cancelling } = useActivity()
  const id = useId()
  const [answers, setAnswers] = useState<Answers>({ niche: '', audience: '', goal: '' })
  const [defaults, setDefaults] = useState<AiDefaults>()
  const [defaultsFailed, setDefaultsFailed] = useState(false)
  /** Empty until the check answers, so that a slow or failed check never blocks. */
  const [missing, setMissing] = useState<ProviderId[]>([])
  const [attempt, setAttempt] = useState(0)
  /** Set only while a chain runs. */
  const [step, setStep] = useState<GuidedStep>()
  const [runId, setRunId] = useState<string>()
  const [similar, setSimilar] = useState<SimilarProfiles>()
  const [failure, setFailure] = useState<GuidedFailure>()
  const [proposal, setProposal] = useState<GuidedProposal>()
  const chain = useRef<Chain | undefined>(undefined)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    let active = true
    void window.socialith.readAiDefaults().then(async (saved) => {
      if (!active) return
      setDefaults(saved)
      setDefaultsFailed(false)
      const found = await missingProviders(window.socialith, saved)
      if (active) setMissing(found)
    }).catch(() => { if (active) setDefaultsFailed(true) })
    return () => { active = false }
  }, [attempt])
  usePageShown(() => { if (!chain.current) setAttempt((value) => value + 1) })
  useEffect(() => () => {
    stop(chain.current)
    chain.current = undefined
  }, [])
  // The Cancel of a run is shared with the Activity menu. A search can still complete after it: the next call must not start.
  useEffect(() => { if (chain.current?.ids.some((one) => cancelling.includes(one))) stop(chain.current) }, [cancelling])
  useEffect(() => { if (focused) heading.current?.focus() }, [focused])

  const running = step !== undefined
  const working = running || proposal !== undefined
  // The way to Settings and back must not lose the answers.
  useKeepPage(working || Boolean(answers.niche.trim() || answers.audience.trim() || answers.goal))
  useEffect(() => {
    onWork(working)
    return () => onWork(false)
  }, [working, onWork])

  async function create(event: FormEvent) {
    event.preventDefault()
    if (chain.current || !defaults || missing.length) return
    const own: Chain = { ids: [] }
    chain.current = own
    setStep('models')
    setRunId(undefined)
    setFailure(undefined)
    const result = await createStrategy({
      api: window.socialith, workspaceId, locale, answers, defaults, similar,
      begin: (next) => {
        if (own.cancelled) return undefined
        const call = crypto.randomUUID()
        own.ids.push(call)
        own.step = next
        setStep(next)
        // The app does not follow a model list, so there is no progress to show.
        setRunId(next === 'models' ? undefined : call)
        return call
      },
      onSimilar: (found) => {
        setSimilar(found)
        if (found.comparison) onComparison(found.comparison)
      }
    })
    if (chain.current !== own) return
    chain.current = undefined
    setStep(undefined)
    if (own.cancelled || result.kind === 'cancelled') return
    if (result.kind === 'failed') {
      setFailure(result)
      // The setup or the model can have changed in Settings meanwhile: the next try must not repeat the old choice.
      setAttempt((value) => value + 1)
      return
    }
    setProposal(result)
    heading.current?.focus()
  }

  /** A model list has no progress panel with a Cancel. Nothing more is awaited. */
  function cancelList() {
    stop(chain.current)
    chain.current = undefined
    setStep(undefined)
    heading.current?.focus()
  }

  /** The proposal went to the editor or is not wanted. The answers stay for another one. */
  function clear() {
    setProposal(undefined)
    setRunId(undefined)
  }

  const providers = defaults && guidedProviders(defaults)
  const searched = similar?.niche === answers.niche.trim() ? similar : undefined
  const failureText = (failed: GuidedFailure): string => {
    const { status, step: failedStep, provider } = failed
    if (status === 'invalid_niche') return t.invalidNiche
    // A list and a search have their own limits.
    if (status === 'timed_out' && failedStep !== 'write') return failedStep === 'models' ? m.strategy.ai.listTimedOut : m.competitors.outcomes.timed_out
    return outcome(status, provider)
  }
  // While a provider is missing, the card above already has the button.
  const needsSetup = failure && missing.length === 0 && ['not_configured', 'authentication_required', 'unavailable', 'model_unavailable'].includes(failure.status)
  return (
    <Card className="grid min-w-0 grid-cols-1 gap-5">
      {/* The same heading for both views: it keeps the focus when the button that changed them is gone. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <h2 ref={heading} tabIndex={-1} className="text-section-title outline-none">{proposal ? t.proposal : t.heading}</h2>
          {!proposal && <InfoNote about={t.heading}><p>{t.about}</p></InfoNote>}
        </div>
        {proposal && <Badge><Sparkles aria-hidden />{t.notSaved}</Badge>}
      </div>
      {proposal ? <Proposal proposal={proposal} replacesOwn={replacesOwn} saving={saving} saveFailed={saveFailed} onSave={() => { if (!onSave(proposal)) clear() }}
        onEdit={() => { clear(); onEdit(proposal) }} onDiscard={() => { clear(); heading.current?.focus() }} /> : <>
        <p className="text-text-secondary">{t.lead}</p>
        <form className="grid gap-5" onSubmit={(event) => void create(event)}>
          <div className="grid max-w-lg gap-1">
            <div className="flex items-center gap-1"><label htmlFor={`${id}-niche`} className="text-label">{t.niche}</label><TermNote term="niche" /></div>
            <Input id={`${id}-niche`} required maxLength={MAX_NICHE} placeholder={t.nicheExample} value={answers.niche} disabled={running}
              onChange={(event) => setAnswers({ ...answers, niche: event.target.value })} />
          </div>
          <div className="grid max-w-lg gap-1">
            <div className="flex items-center gap-1"><label htmlFor={`${id}-audience`} className="text-label">{t.audience}</label><TermNote term="audience" /></div>
            <textarea id={`${id}-audience`} className={cn(controlClass, 'h-auto min-h-20 resize-y px-3 py-2 placeholder:text-text-muted')} maxLength={NICHE_LIMITS.audience}
              placeholder={t.audienceExample} value={answers.audience} disabled={running} onChange={(event) => setAnswers({ ...answers, audience: event.target.value })} />
          </div>
          <fieldset className="grid gap-2" disabled={running}>
            <legend className="mb-1 text-label">{t.goal}</legend>
            <div className="flex flex-wrap gap-2">
              {(['', ...NICHE_GOALS] as const).map((goal) => (
                <label key={goal} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-input border border-border-control px-3 text-sm has-checked:border-primary has-checked:bg-primary-soft">
                  <input type="radio" name={`${id}-goal`} className="size-4 shrink-0 accent-primary" checked={answers.goal === goal} onChange={() => setAnswers({ ...answers, goal })} />
                  {t.goals[goal || 'none']}
                </label>
              ))}
            </div>
          </fieldset>

          {defaults && providers && <div className="grid gap-1 text-caption text-text-secondary">
            <p className="text-label">{t.sent}</p>
            <ul className="list-disc space-y-1 pl-5 break-words">
              <li>{t.sentSearch}: <span className="text-text">{describe(sectionChoice(defaults, 'research'))}</span></li>
              <li>{t.sentWrite}: <span className="text-text">{describe(sectionChoice(defaults, 'strategy'))}</span></li>
            </ul>
            <p>{t.stored}</p>
            {providers.write === 'openrouter' && <p className="text-sm text-warning">{t.paid}</p>}
            <Button variant="ghost" className="-ml-2 min-h-8 justify-self-start px-2" disabled={running} onClick={onOpenAi}>{m.competitors.changeModel}</Button>
          </div>}

          {!defaults && defaultsFailed ? <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm text-danger">{m.agent.statuses.error}</p>
            <Button variant="secondary" onClick={() => setAttempt((value) => value + 1)}>{m.strategy.retry}</Button>
          </div> : missing.length > 0 && !running ? <div className="flex flex-wrap items-center gap-3 rounded-input border border-border p-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-medium">{t.connect}</p>
              <p className="text-sm text-text-secondary">{t.notConnected(missing.map((provider) => m.strategy.ai.providers[provider]).join(' · '))}</p>
            </div>
            <Button onClick={onOpenAi}>{t.connectAction}</Button>
          </div> : null}
          <div className="flex flex-wrap gap-2">
            {(running || missing.length === 0) && <Button type="submit" loading={running} disabled={running || !defaults}>
              {!running && <Sparkles aria-hidden />}{running ? t.running : failure ? m.strategy.retry : t.run}
            </Button>}
            <Button variant="secondary" disabled={running} onClick={() => onWriteByHand(answers)}>{t.byHand}</Button>
          </div>
        </form>

        {running && <ol className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {(['search', 'write'] as const).map((name, index) => {
            const done = name === 'search' && searched !== undefined
            return <li key={name} aria-current={step === name ? 'step' : undefined}
              className={cn('flex items-center gap-2', step === name ? 'font-medium' : 'text-text-secondary')}>
              {done ? <Check aria-hidden className="size-4 text-success" /> : <span aria-hidden className="tabular-nums">{index + 1}.</span>}{t.steps[name]}
            </li>
          })}
        </ol>}
        {step === 'models' && <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="text-sm">{t.checkingModel}</p>
          <Button variant="secondary" onClick={cancelList}>{m.activity.cancel}</Button>
        </div>}
        <RunProgress runId={runId} waiting={running} />
        <div aria-live="polite" className="grid gap-2 empty:absolute">
          {searched && (running || failure) && <p className="text-sm text-text-secondary">{profiles(searched)}</p>}
          {failure && <>
            <p role="alert" className="text-sm text-danger">{failureText(failure)}</p>
            {failure.costUsd && <p className="text-caption text-text-secondary">{m.strategy.ai.cost(failure.costUsd)}</p>}
            {searched && <p className="text-caption text-text-secondary">{t.searchKept}</p>}
          </>}
        </div>
        {needsSetup && <Button variant="secondary" className="justify-self-start" onClick={onOpenAi}>{m.competitors.setup}</Button>}
      </>}
    </Card>
  )
}
