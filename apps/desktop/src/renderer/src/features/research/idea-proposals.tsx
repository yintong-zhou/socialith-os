import { Sparkles } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useKeepPage, usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { controlClass, Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { RunProgress } from '@/features/activity/run-progress'
import { RunSkills } from '@/features/activity/run-skills'
import { useCliStatus } from '@/features/agent/model-select'
import { intlLocale, useI18n, type Locale } from '@/i18n'
import { cn } from '@/lib/utils'
import { sectionChoice } from '../../../../shared/ai-defaults'
import { rankReels } from '../../../../shared/reels'
import {
  IDEA_KINDS, IDEA_LIMITS, MAX_SENT_COMPETITORS, needsOwnFacts, TREND_PERIODS,
  type IdeaProposal, type ProposeIdeasResult, type ResearchIdea, type Trend, type TrendPeriod
} from '../../../../shared/research'
import { SourceLink } from './competitor-panel'
import { chosenComparison, proposalBlock } from './idea-rules'
import { PostTypeSelect } from './post-type-select'
import { ReelPicker } from './reel-picker'
import { keptPicks } from './reel-rules'
import { RunOptions } from './run-options'

/** `niche` is the one of the brief that was sent: the brief can change before the idea is saved. */
type Proposal = IdeaProposal & { id: number; niche: string }

async function readSource(workspaceId: string) {
  const [brief, defaults, comparisons, reels] = await Promise.all([
    window.socialith.getNicheBrief(workspaceId), window.socialith.readAiDefaults(), window.socialith.listComparisons(workspaceId),
    window.socialith.listReels(workspaceId)
  ])
  return { brief, defaults, comparisons, ranking: rankReels(reels) }
}
type Source = Awaited<ReturnType<typeof readSource>>

/** A calendar date: read as UTC, or it can show the day before. */
const pageDay = (date: string, locale: Locale): string =>
  new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date))

/** What a dated page says is spreading. Only to read: what the operator can save are the ideas. */
function TrendRow({ trend, missing }: { trend: Trend; missing: boolean }) {
  const { locale, m: { research: { proposals: t } } } = useI18n()
  const [linkFailed, setLinkFailed] = useState(false)
  return <li className="grid min-w-0 grid-cols-1 gap-2 py-4">
    <h4 className="break-words font-medium">{trend.title}</h4>
    <p className="whitespace-pre-wrap break-words text-sm">{trend.evidence}</p>
    <p className="text-caption text-text-secondary">{t.pageDate(pageDay(trend.publishedOn, locale))}</p>
    <div><SourceLink row={trend} missing={missing} onOpened={(ok) => setLinkFailed(!ok)} /></div>
    {linkFailed && <p role="alert" className="text-sm text-danger">{t.linkFailed}</p>}
  </li>
}

function ProposalRow({ proposal, missing, workspaceId, onSaved, onDiscard }: {
  proposal: Proposal; missing: boolean; workspaceId: string; onSaved: (idea: ResearchIdea) => void; onDiscard: () => void
}) {
  const { locale, m: { research, studio, plan } } = useI18n()
  const t = research.proposals
  const [title, setTitle] = useState(proposal.title)
  const [evidence, setEvidence] = useState(proposal.evidence)
  const [postType, setPostType] = useState(proposal.postType)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<'duplicate' | 'operationFailed' | 'linkFailed'>()

  async function save(): Promise<void> {
    setSaving(true)
    setProblem(undefined)
    try {
      const result = await window.socialith.addResearchIdea(workspaceId, { title, evidence, postType, niche: proposal.niche, sourceUrl: proposal.sourceUrl, status: 'saved' })
      if (result.kind === 'created') return onSaved(result.idea)
      setProblem(result.kind === 'duplicate' ? 'duplicate' : 'operationFailed')
    } catch { setProblem('operationFailed') }
    setSaving(false)
  }

  const saveLabel = saving ? studio.saving : research.save
  return <li className="grid min-w-0 grid-cols-1 gap-2 py-4">
    <p className="text-caption text-text-secondary">{t.kinds[proposal.kind]} · {proposal.pillar}</p>
    {editing ? <>
      <label className="grid gap-1 text-label">{research.title}
        <Input maxLength={IDEA_LIMITS.title} value={title} disabled={saving} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label className="grid gap-1 text-label">{research.evidence}
        <textarea className={cn(controlClass, 'h-auto min-h-24 resize-y px-3 py-2')} maxLength={4000} value={evidence} disabled={saving}
          onChange={(event) => setEvidence(event.target.value)} />
      </label>
      <label className="grid gap-1 justify-self-start text-label">{plan.postType}
        <PostTypeSelect value={postType} disabled={saving} onChange={setPostType} />
      </label>
    </> : <>
      <h4 className="break-words font-medium">{title}</h4>
      <p className="whitespace-pre-wrap break-words text-sm">{evidence}</p>
      {/* The reason is the AI's, for its own choice only. */}
      {postType && <p className="break-words text-sm text-text-secondary">
        {postType === proposal.postType ? t.suggestedType(studio.formats[postType], proposal.postTypeReason) : `${plan.postType}: ${studio.formats[postType]}`}
      </p>}
    </>}
    {proposal.opening && <p className="text-caption wrap-anywhere text-text-secondary">{t.builtOn(proposal.opening)}</p>}
    {proposal.publishedOn && <p className="text-caption text-text-secondary">{t.pageDate(pageDay(proposal.publishedOn, locale))}</p>}
    <div><SourceLink row={proposal} missing={missing} onOpened={(ok) => setProblem(ok ? undefined : 'linkFailed')} /></div>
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

/**
 * YIN-74: ideas from the niche brief and a web search. They live here until the operator saves them, one by one.
 * With a period the run also brings back what dated pages say is spreading, which is never saved.
 */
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
  const indexHint = useId()
  const [source, setSource] = useState<Source>()
  const [period, setPeriod] = useState<TrendPeriod | null>(30)
  /** See chosenComparison. */
  const [picked, setPicked] = useState<string>()
  /** See keptPicks. */
  const [pickedReels, setPickedReels] = useState<string[]>([])
  const [attempt, setAttempt] = useState(0)
  const [running, setRunning] = useState(false)
  /** The last run, also after its end. `turn` is set only while its answer is awaited. */
  const [runId, setRunId] = useState<string>()
  /** What the last run started from: a page shown again reads the source anew, and the operator can change the period. */
  const [asked, setAsked] = useState<{ source: Source; ideaCount: number; period: TrendPeriod | null }>()
  const [status, setStatus] = useState<Exclude<ProposeIdeasResult['status'], 'completed'> | 'only_trends' | 'only_ideas' | 'error'>()
  /** With the period of their run: a later run that fails leaves them here. */
  const [trends, setTrends] = useState<{ period: TrendPeriod; rows: Trend[] }>()
  const [proposals, setProposals] = useState<Proposal[]>([])
  /** Sources whose page does not exist. It only grows, so the answer about an earlier run does no harm. */
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set())
  const [savedCount, setSavedCount] = useState(0)
  const turn = useRef<string | undefined>(undefined)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    let active = true
    void readSource(workspaceId).then((value) => {
      if (active) { setSource(value); setStatus(undefined) }
    }).catch(() => { if (active) setStatus('error') })
    return () => {
      active = false
      if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {})
      turn.current = undefined
    }
  }, [workspaceId, attempt])
  // With Reels picked too: a look at the Reels tab must not drop them.
  useKeepPage(running || proposals.length > 0 || trends !== undefined || pickedReels.length > 0)
  usePageShown(() => void readSource(workspaceId).then(setSource).catch(() => {}))
  const block = source && proposalBlock(source.brief)
  useEffect(() => onBlocked(block !== undefined), [block, onBlocked])

  async function propose(): Promise<void> {
    if (turn.current || !source?.brief) return
    const { niche } = source.brief
    const id = crypto.randomUUID()
    turn.current = id
    setRunId(id)
    setRunning(true)
    setAsked({ source, ideaCount, period })
    setStatus(undefined)
    setSavedCount(0)
    try {
      const result = await window.socialith.proposeIdeas(id, workspaceId, { period, comparisonId: comparison?.id ?? null, reelIds }, locale)
      if (turn.current !== id) return
      if (result.status === 'completed') {
        setProposals(result.ideas.map((idea, index) => ({ ...idea, id: index, niche })))
        setTrends(period && result.trends?.length ? { period, rows: result.trends } : undefined)
        if (result.ideas.length === 0) setStatus('only_trends')
        else if (result.trends?.length === 0) setStatus('only_ideas')
        // After the results, which do not wait for it. When it fails nothing is known, so nothing is said.
        void window.socialith.checkIdeaSources(workspaceId, id)
          .then((addresses) => setMissing((current) => new Set([...current, ...addresses]))).catch(() => {})
      } else {
        setStatus(result.status)
        if (result.status === 'no_results') setTrends(undefined)
      }
    } catch { if (turn.current === id) setStatus('error') }
    finally { if (turn.current === id) { turn.current = undefined; setRunning(false) } }
  }

  /** The row that had the focus is gone. */
  function remove(id: number): void {
    setProposals((current) => current.filter((proposal) => proposal.id !== id))
    heading.current?.focus()
  }

  // What was read or added during a run must not change what the run was asked.
  const sent = running && asked ? asked : { source, ideaCount }
  const brief = sent.source?.brief
  const comparisons = sent.source?.comparisons ?? []
  const comparison = brief ? chosenComparison(picked, brief, comparisons) : undefined
  const ranking = sent.source?.ranking ?? rankReels([])
  const reelIds = keptPicks(pickedReels, ranking.ranked)
  const choice = sent.source && sectionChoice(sent.source.defaults, 'research')
  /** The provider of the last run: the defaults can change after it. */
  const askedProvider = asked && sectionChoice(asked.source.defaults, 'research')?.provider
  const showIndexHint = period !== null && choice?.provider !== 'claude'
  const outcomeText = status === 'no_results' && asked?.period ? t.noRecentResults(asked.period)
    : status && status !== 'cancelled' && (status === 'no_brief' || status === 'no_go' || status === 'no_results' || status === 'invalid_result'
    || status === 'only_trends' || status === 'only_ideas' || status === 'timed_out' || status === 'error' ? t.outcomes[status] : cliStatus(status, askedProvider === 'claude' ? 'claude' : 'codex'))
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
      <div className="grid gap-4 @md:grid-cols-2">
        <div className="grid min-w-0 content-start gap-1">
          <label className="grid min-w-0 gap-1 text-label">{t.period}
            <NativeSelect value={period ?? ''} disabled={running} aria-describedby={showIndexHint ? indexHint : undefined}
              onChange={(event) => setPeriod(TREND_PERIODS.find((days) => String(days) === event.target.value) ?? null)}>
              {TREND_PERIODS.map((days) => <option key={days} value={days}>{t.lastDays(days)}</option>)}
              <option value="">{t.noPeriod}</option>
            </NativeSelect>
          </label>
          {showIndexHint && <p id={indexHint} className="text-caption text-text-secondary">{t.indexHint}</p>}
        </div>
        {comparisons.length > 0 ? <label className="grid min-w-0 content-start gap-1 text-label">{t.comparison}
          <NativeSelect value={comparison?.id ?? ''} disabled={running} onChange={(event) => setPicked(event.target.value)}>
            <option value="">{t.noComparison}</option>
            {comparisons.map((item) => <option key={item.id} value={item.id}>{item.niche} · {new Date(item.createdAt).toLocaleString(locale)}</option>)}
          </NativeSelect>
        </label> : <div className="grid min-w-0 content-start gap-1">
          <p className="text-label">{t.comparison}</p>
          <p className="text-sm text-text-secondary">{t.noSavedComparison}</p>
        </div>}
        <ReelPicker ranking={ranking} picked={reelIds} disabled={running} onChange={setPickedReels} />
      </div>
      <div className="grid gap-1">
        <p className="text-label">{m.studio.ai.context}</p>
        <ul className="list-disc space-y-1 break-words pl-5 text-caption text-text-secondary">
          <li>{t.sentBrief(brief.niche)}</li>
          <li>{t.sentIdeas(sent.ideaCount)}</li>
          {comparison && <li>{t.sentCompetitors(Math.min(MAX_SENT_COMPETITORS, comparison.competitors.length))}</li>}
          {reelIds.length > 0 && <li>{t.sentReels(reelIds.length)}</li>}
          {period && <li>{t.sentPeriod(period)}</li>}
        </ul>
        <p className="text-caption text-text-secondary">{t.checksSources}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {/* A new run replaces both lists. It waits until every proposal is saved or discarded, not for the trends: those cannot be saved. */}
        <Button disabled={running || proposals.length > 0} loading={running} onClick={() => void propose()}>{!running && <Sparkles aria-hidden />}{running ? m.competitors.searching : t.run}</Button>
        {(proposals.length > 0 || trends) && <Button variant="ghost" disabled={running} onClick={() => { setProposals([]); setTrends(undefined); setStatus(undefined); heading.current?.focus() }}>{t.discardAll}</Button>}
      </div>
      <RunOptions choice={choice ?? null} busy={running} onOpenAgent={onOpenAgent}><RunSkills stage={period ? 'trends' : 'ideas'} busy={running} /></RunOptions>
    </>}
    <RunProgress runId={runId} />
    {outcomeText && <p role="status" className="text-sm">{outcomeText}</p>}
    {(status === 'not_configured' || status === 'authentication_required' || status === 'unavailable') &&
      <Button variant="secondary" className="justify-self-start" onClick={onOpenAgent}>{m.competitors.setup}</Button>}
    {savedCount > 0 && <p role="status" className="text-sm text-success">{t.saved(savedCount)}</p>}
    {[...proposals, ...trends?.rows ?? []].some(({ sourceUrl }) => missing.has(sourceUrl)) && <p role="status" className="text-sm text-warning">{t.missingSources}</p>}
    {trends && <div className="grid min-w-0 grid-cols-1 gap-1">
      <div className="flex items-center gap-1">
        <h3 className="text-card-title">{t.trends(trends.period, trends.rows.length)}</h3>
        <InfoNote about={t.trends(trends.period, trends.rows.length)}><p>{notes.trends}</p></InfoNote>
      </div>
      <p className="text-sm text-text-secondary">{t.trendsHint}</p>
      <ul className="mt-2 divide-y border-y">{trends.rows.map((trend, index) => <TrendRow key={index} trend={trend} missing={missing.has(trend.sourceUrl)} />)}</ul>
    </div>}
    {brief && proposals.length > 0 && <div className="grid min-w-0 grid-cols-1 gap-1">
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
        {proposals.map((proposal) => <ProposalRow key={proposal.id} proposal={proposal} missing={missing.has(proposal.sourceUrl)} workspaceId={workspaceId}
          onDiscard={() => remove(proposal.id)}
          onSaved={(idea) => { onSaved(idea); setSavedCount((count) => count + 1); remove(proposal.id) }} />)}
      </ul>
    </div>}
  </Card>
}
