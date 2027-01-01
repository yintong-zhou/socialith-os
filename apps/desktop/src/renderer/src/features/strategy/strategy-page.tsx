import { useEffect, useRef, useState } from 'react'
import { useKeepPage, usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { InfoNote } from '@/components/ui/info-note'
import { Skeleton } from '@/components/ui/skeleton'
import { useI18n } from '@/i18n'
import type { SettingsSectionId } from '@/features/settings/settings-page'
import type { Comparison } from '../../../../shared/competitors'
import type { NicheAssessment, NicheBrief, NicheBriefInput } from '../../../../shared/niche'
import type { StudioWorkspace } from '../../../../shared/studio'
import { AiPanel } from './ai-panel'
import { BriefEditor } from './brief-editor'
import { BriefSummary } from './brief-summary'
import { isDirty, toDraft, toInput, type Draft } from './draft'
import type { GuidedProposal } from './guided'
import { GuidedStart } from './guided-start'

/**
 * The Strategy tab (YIN-51): the workspace's niche brief. Without one it starts from three questions and the AI. A saved one is a
 * summary to read. The editor is one click away from both.
 */
export function StrategyPage({ workspace, onSaved, onOpenIdeas, onOpenSettings }: {
  workspace: StudioWorkspace; onSaved: () => void; onOpenIdeas: () => void; onOpenSettings: (section: SettingsSectionId) => void
}) {
  const workspaceId = workspace.id
  const { m } = useI18n()
  const t = m.strategy
  const notes = m.notes.strategy
  const [brief, setBrief] = useState<NicheBrief | null>()
  const [comparisons, setComparisons] = useState<Comparison[]>([])
  const [draft, setDraft] = useState<Draft>(() => toDraft(null))
  const [pending, setPending] = useState<NicheAssessment>()
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<'saved' | 'saveError' | 'invalid' | 'applied' | 'replaces'>()
  const [editing, setEditing] = useState(false)
  /** The operator has changed the view with a button, which is then gone: the new heading takes the focus. */
  const [moved, setMoved] = useState(false)
  /** The guided start has a run in progress or a proposal waiting. */
  const [guiding, setGuiding] = useState(false)
  const page = useRef<HTMLElement>(null)

  useEffect(() => {
    let active = true
    void Promise.all([window.socialith.getNicheBrief(workspaceId), window.socialith.listComparisons(workspaceId)]).then(([value, items]) => {
      if (!active) return
      setBrief(value)
      setDraft(toDraft(value))
      setComparisons(items)
    }).catch(() => { if (active) setLoadError(true) })
    return () => { active = false }
  }, [workspaceId, attempt])

  const dirty = brief !== undefined && isDirty(draft, brief)
  const edited = dirty || pending !== undefined
  useKeepPage(edited)
  usePageShown(() => {
    void Promise.all([window.socialith.getNicheBrief(workspaceId), window.socialith.listComparisons(workspaceId)]).then(([value, items]) => {
      setComparisons(items)
      // An MCP client can save a brief meanwhile. It must not close the guided start with a run in it.
      if (guiding) return
      // Also with edits here: the decision is made in Compare niches.
      setBrief(value)
      // Typing can start before the answer arrives.
      if (!edited) setDraft((current) => current === draft ? toDraft(value) : current)
    }).catch(() => {})
  })

  // An attached assessment describes the content it came with: any later edit detaches it. "Apply whole proposal"
  // applies its fields first and attaches its assessment after, so it keeps the pair.
  const update = (fields: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...fields }))
    setPending(undefined)
    setMessage(undefined)
  }

  function show(editor: boolean) {
    setEditing(editor)
    setMoved(true)
    setMessage(undefined)
  }

  /** From the panel below, which keeps the focus: more fields can follow. */
  function applied() {
    setMessage('applied')
    if (!editing) { setEditing(true); setMoved(false) }
  }

  function discard() {
    setDraft(toDraft(brief ?? null))
    setPending(undefined)
    // The button is gone with its notice.
    page.current?.focus()
  }

  async function store(input: NicheBriefInput) {
    setSaving(true)
    setMessage(undefined)
    try {
      const saved = await window.socialith.saveNicheBrief(workspaceId, input)
      // The saved brief can differ: the decision may reset and a changed brief without an assessment drops the old one.
      setBrief(saved)
      setDraft(toDraft(saved))
      setPending(undefined)
      show(false)
      setMessage('saved')
      onSaved()
    } catch { setMessage('saveError') }
    finally { setSaving(false) }
  }

  function save() {
    const input = toInput(draft, pending)
    if (input) void store(input)
    else setMessage('invalid')
  }

  function editProposal({ author, similar }: GuidedProposal, reason: 'applied' | 'invalid' | 'replaces' = 'applied') {
    setDraft(toDraft({ ...author.brief, comparisonId: similar.comparison?.id ?? null }))
    setPending(author.assessment)
    show(true)
    setMessage(reason)
  }

  /** In one click, so straight from the proposal: the draft would change only after this. */
  function saveProposal(proposal: GuidedProposal): boolean {
    const { author, similar } = proposal
    const input = toInput(toDraft({ ...author.brief, comparisonId: similar.comparison?.id ?? null }), author.assessment)
    if (input) void storeFirst(input, proposal)
    else editProposal(proposal, 'invalid')
    return input !== null
  }

  /** An MCP client can have saved a strategy while the proposal waited. One click must not replace it: the editor shows both. */
  async function storeFirst(input: NicheBriefInput, proposal: GuidedProposal) {
    setSaving(true)
    setMessage(undefined)
    try {
      const existing = await window.socialith.getNicheBrief(workspaceId)
      if (!existing) return await store(input)
      setBrief(existing)
      editProposal(proposal, 'replaces')
    } catch { setMessage('saveError') }
    finally { setSaving(false) }
  }

  if (brief === undefined) {
    return <section className="grid grid-cols-1 gap-5">
      {loadError ? <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-danger">{t.loadError}</p>
        <Button variant="secondary" onClick={() => { setLoadError(false); setAttempt((value) => value + 1) }}>{t.retry}</Button>
      </div> : <Skeleton label={t.loading} rows={8} className="[&>div]:h-10" />}
    </section>
  }

  const { accounts } = workspace
  return (
    <section ref={page} tabIndex={-1} className="grid grid-cols-1 gap-5 outline-none">
      {/* Not while a run or a proposal of the guided start is open: that one is decided first, and it says what it would replace. */}
      {edited && !editing && !guiding && <div className="flex flex-wrap items-center gap-2 rounded-card border border-warning/40 px-5 py-3">
        <p className="min-w-0 flex-1 basis-56 text-sm text-warning">{brief ? notes.unsaved.edits : notes.unsaved.first}</p>
        <Button variant="secondary" onClick={() => show(true)}>{notes.unsaved.resume}</Button>
        <Button variant="ghost" disabled={saving} onClick={discard}>{notes.unsaved.discard}</Button>
      </div>}
      {editing && <BriefEditor brief={brief} draft={draft} dirty={dirty} pending={pending} comparisons={comparisons} saving={saving}
        message={message === 'saved' ? undefined : message} focused={moved} onChange={update} onDropAssessment={() => setPending(undefined)}
        onSave={save} onBack={() => show(false)} />}
      {brief && !editing && <BriefSummary brief={brief} saved={message === 'saved'} focused={moved} onEdit={() => show(true)} onOpenIdeas={onOpenIdeas} />}
      {/* Hidden, not unmounted: the answers stay. */}
      {!brief && <div hidden={editing}>
        <GuidedStart workspaceId={workspaceId} replacesOwn={edited} saving={saving} saveFailed={message === 'saveError'} focused={moved && !editing} onWork={setGuiding}
          onComparison={(comparison) => setComparisons((items) => [comparison, ...items])} onSave={saveProposal} onEdit={(proposal) => editProposal(proposal)}
          onWriteByHand={({ niche, audience }) => { if (!edited && (niche.trim() || audience.trim())) update({ niche, audience }); show(true) }}
          onOpenAi={() => onOpenSettings('ai')} />
      </div>}
      {/* Always in this place: a run goes on while the view above it changes. */}
      <div hidden={!brief && !editing}>
        <AiPanel workspaceId={workspaceId} draft={draft} onOpenAgent={() => onOpenSettings('ai')}
          onApply={(fields) => { update(fields); applied() }}
          onUseAssessment={(assessment) => { setPending(assessment); applied() }} />
      </div>
      <div className="flex flex-wrap items-center gap-x-1 text-sm text-text-secondary">
        <p className="min-w-0 break-words">{accounts.length
          ? `${t.accounts.heading}: ${accounts.map(({ handle, focus }) => `@${handle}${focus && ` (${focus})`}`).join(', ')}`
          : t.accounts.empty}</p>
        {accounts.length > 0 && <InfoNote about={t.accounts.heading}><p>{t.accounts.body}</p></InfoNote>}
        <Button variant="ghost" className="min-h-8 px-2" onClick={() => onOpenSettings('workspaces')}>{t.accounts.manage}</Button>
      </div>
    </section>
  )
}
