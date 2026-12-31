import { Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useKeepPage, usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { controlClass, Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { RunProgress } from '@/features/activity/run-progress'
import { RunSkills } from '@/features/activity/run-skills'
import { useCliStatus } from '@/features/agent/model-select'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { sectionChoice, type AiDefaults } from '../../../../shared/ai-defaults'
import type { NicheBrief } from '../../../../shared/niche'
import { IDEA_KINDS, IDEA_LIMITS, needsOwnFacts, type IdeaProposal, type ProposeIdeasResult, type ResearchIdea } from '../../../../shared/research'
import { SourceLink } from './competitor-panel'
import { proposalBlock } from './idea-rules'
import { RunOptions } from './run-options'

/** `niche` is the one of the brief that was sent: the brief can change before the idea is saved. */
type Proposal = IdeaProposal & { id: number; niche: string }

function ProposalRow({ proposal, workspaceId, onSaved, onDiscard }: {
  proposal: Proposal; workspaceId: string; onSaved: (idea: ResearchIdea) => void; onDiscard: () => void
}) {
  const { m: { research, studio } } = useI18n()
  const t = research.proposals
  const [title, setTitle] = useState(proposal.title)
  const [evidence, setEvidence] = useState(proposal.evidence)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<'duplicate' | 'operationFailed' | 'linkFailed'>()

  async function save(): Promise<void> {
    setSaving(true)
    setProblem(undefined)
    try {
      const result = await window.socialith.addResearchIdea(workspaceId, { title, evidence, niche: proposal.niche, sourceUrl: proposal.sourceUrl, status: 'saved' })
      if (result.kind === 'created') return onSaved(result.idea)
      setProblem(result.kind === 'duplicate' ? 'duplicate' : 'operationFailed')
    } catch { setProblem('operationFailed') }
    setSaving(false)
  }

  const saveLabel = saving ? studio.saving : research.save
  return <li className="grid min-w-0 gap-2 py-4">
    <p className="text-caption text-text-secondary">{t.kinds[proposal.kind]} · {proposal.pillar}</p>
    {editing ? <>
      <label className="grid gap-1 text-label">{research.title}
        <Input maxLength={IDEA_LIMITS.title} value={title} disabled={saving} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label className="grid gap-1 text-label">{research.evidence}
        <textarea className={cn(controlClass, 'h-auto min-h-24 resize-y px-3 py-2')} maxLength={4000} value={evidence} disabled={saving}
          onChange={(event) => setEvidence(event.target.value)} />
      </label>
    </> : <>
      <h4 className="break-words font-medium">{title}</h4>
      <p className="whitespace-pre-wrap break-words text-sm">{evidence}</p>
    </>}
    <div><SourceLink row={proposal} onOpened={(ok) => setProblem(ok ? undefined : 'linkFailed')} /></div>
    {needsOwnFacts(proposal.kind) && <p className="text-sm text-text-secondary">{t.ownFacts}</p>}
    {problem && <p role="alert" className="text-sm text-danger">{problem === 'linkFailed' ? t.linkFailed : research[problem]}</p>}
    <div className="flex flex-wrap gap-2">
      <Button aria-label={`${saveLabel}: ${title}`} disabled={saving || !title.trim() || !evidence.trim()} loading={saving} onClick={() => void save()}>{saveLabel}</Button>
      <Button variant="secondary" aria-label={`${editing ? t.doneEditing : t.edit}: ${title}`} disabled={saving} onClick={() => setEditing(!editing)}>
        {editing ? t.doneEditing : t.edit}
      </Button>
      <Button variant="ghost" aria-label={`${t.discard}: ${title}`} disabled={saving} onClick={onDiscard}>{t.discard}</Button>
    </div>
  </li>
}

/** YIN-74: ideas from the niche brief and a web search. They live here until the operator saves them, one by one. */
export function IdeaProposals({ workspaceId, ideaCount, onSaved, onBlocked, onOpenAgent, onOpenStrategy }: {
  workspaceId: string; ideaCount: number; onSaved: (idea: ResearchIdea) => void
  /** Whether the brief must be written or changed before anything can be proposed. */
  onBlocked: (blocked: boolean) => void
  onOpenAgent: () => void; onOpenStrategy: () => void
}) {
  const { locale, m } = useI18n()
  const t = m.research.proposals
  const notes = m.notes.research
  const cliStatus = useCliStatus()
  const [source, setSource] = useState<{ brief: NicheBrief | null; defaults: AiDefaults }>()
  const [attempt, setAttempt] = useState(0)
  const [running, setRunning] = useState(false)
  /** The last run, also after its end. `turn` is set only while its answer is awaited. */
  const [runId, setRunId] = useState<string>()
  const [status, setStatus] = useState<Exclude<ProposeIdeasResult['status'], 'completed'> | 'error'>()
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [savedCount, setSavedCount] = useState(0)
  const turn = useRef<string | undefined>(undefined)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    let active = true
    void Promise.all([window.socialith.getNicheBrief(workspaceId), window.socialith.readAiDefaults()]).then(([brief, defaults]) => {
      if (active) { setSource({ brief, defaults }); setStatus(undefined) }
    }).catch(() => { if (active) setStatus('error') })
    return () => {
      active = false
      if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {})
      turn.current = undefined
    }
  }, [workspaceId, attempt])
  useKeepPage(running || proposals.length > 0)
  usePageShown(() => {
    void Promise.all([window.socialith.getNicheBrief(workspaceId), window.socialith.readAiDefaults()])
      .then(([brief, defaults]) => setSource({ brief, defaults })).catch(() => {})
  })
  const block = source && proposalBlock(source.brief)
  useEffect(() => onBlocked(block !== undefined), [block, onBlocked])

  async function propose(): Promise<void> {
    if (turn.current || !source?.brief) return
    const { niche } = source.brief
    const id = crypto.randomUUID()
    turn.current = id
    setRunId(id)
    setRunning(true)
    setStatus(undefined)
    setSavedCount(0)
    try {
      const result = await window.socialith.proposeIdeas(id, workspaceId, locale)
      if (turn.current !== id) return
      if (result.status === 'completed') setProposals(result.ideas.map((idea, index) => ({ ...idea, id: index, niche })))
      else setStatus(result.status)
    } catch { if (turn.current === id) setStatus('error') }
    finally { if (turn.current === id) { turn.current = undefined; setRunning(false) } }
  }

  /** The row that had the focus is gone. */
  function remove(id: number): void {
    setProposals((current) => current.filter((proposal) => proposal.id !== id))
    heading.current?.focus()
  }

  const brief = source?.brief
  const choice = source && sectionChoice(source.defaults, 'research')
  const outcomeText = status && status !== 'cancelled' && (status === 'no_brief' || status === 'no_go' || status === 'no_results' || status === 'invalid_result'
    || status === 'timed_out' || status === 'error' ? t.outcomes[status] : cliStatus(status, choice?.provider === 'claude' ? 'claude' : 'codex'))
  // A decision made during a run must not hide what the run was asked.
  const blocked = running ? undefined : block
  return <Card className="grid min-w-0 grid-cols-1 gap-4">
    <div className="grid gap-1">
      <div className="flex items-center gap-1">
        <h2 ref={heading} tabIndex={-1} className="text-section-title outline-none">{t.heading}</h2>
        <InfoNote about={t.heading}><p>{notes.proposals}</p></InfoNote>
      </div>
      <p className="text-sm text-text-secondary">{t.hint}</p>
    </div>
    {!source && (status === 'error'
      ? <Button variant="secondary" className="justify-self-start" onClick={() => { setStatus(undefined); setAttempt((value) => value + 1) }}>{m.research.retry}</Button>
      : <Skeleton label={m.research.loading} rows={4} />)}
    {blocked && <div className="grid justify-items-start gap-3">
      <p className="text-sm">{t.outcomes[blocked]}</p>
      <Button onClick={onOpenStrategy}>{notes.openStrategy}</Button>
    </div>}
    {brief && !blocked && <>
      <div className="grid gap-1">
        <p className="text-label">{m.studio.ai.context}</p>
        <ul className="list-disc space-y-1 break-words pl-5 text-caption text-text-secondary">
          <li>{t.sentBrief(brief.niche)}</li>
          <li>{t.sentIdeas(ideaCount)}</li>
        </ul>
      </div>
      <div className="flex flex-wrap gap-2">
        {/* A new run replaces the list, so it waits until every proposal is saved or discarded. */}
        <Button disabled={running || proposals.length > 0} loading={running} onClick={() => void propose()}>{!running && <Sparkles aria-hidden />}{running ? m.competitors.searching : t.run}</Button>
        {proposals.length > 0 && <Button variant="ghost" onClick={() => { setProposals([]); heading.current?.focus() }}>{t.discardAll}</Button>}
      </div>
      <RunOptions choice={choice ?? null} busy={running} onOpenAgent={onOpenAgent}><RunSkills stage="ideas" busy={running} /></RunOptions>
    </>}
    <RunProgress runId={runId} />
    {outcomeText && <p role="status" className="text-sm">{outcomeText}</p>}
    {(status === 'not_configured' || status === 'authentication_required' || status === 'unavailable') &&
      <Button variant="secondary" className="justify-self-start" onClick={onOpenAgent}>{m.competitors.setup}</Button>}
    {savedCount > 0 && <p role="status" className="text-sm text-success">{t.saved(savedCount)}</p>}
    {brief && proposals.length > 0 && <div className="grid min-w-0 gap-1">
      <div className="flex items-center gap-1">
        <h3 className="text-card-title">{t.results(proposals.length)}</h3>
        <InfoNote about={t.results(proposals.length)}><p>{notes.verify}</p></InfoNote>
      </div>
      <p className="text-sm text-text-secondary">{t.resultsHint}</p>
      <div className="flex items-center gap-1">
        <p className="text-sm text-text-secondary">{notes.kindsLabel}: {IDEA_KINDS.map((kind) => t.kinds[kind]).join(', ')}</p>
        <InfoNote about={notes.kindsLabel}>
          {IDEA_KINDS.map((kind) => <p key={kind}><span className="font-medium">{t.kinds[kind]}</span>: {notes.kinds[kind]}</p>)}
          <p>{notes.ownFacts}</p>
        </InfoNote>
      </div>
      <ul className="mt-2 divide-y border-y">
        {proposals.map((proposal) => <ProposalRow key={proposal.id} proposal={proposal} workspaceId={workspaceId}
          onDiscard={() => remove(proposal.id)}
          onSaved={(idea) => { onSaved(idea); setSavedCount((count) => count + 1); remove(proposal.id) }} />)}
      </ul>
    </div>}
  </Card>
}
