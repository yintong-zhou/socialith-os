import { ExternalLink, Lightbulb, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useKeepPage, usePageShown } from '@/components/layout/kept-pages'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { useI18n } from '@/i18n'
import { filterResearchIdeas, IDEA_STATUSES, ideaStatus, normalizeResearchText, type IdeaStatus, type ResearchIdea } from '../../../../shared/research'
import { IdeaForm } from './idea-form'
import { IdeaProposals } from './idea-proposals'
import { showFilters } from './idea-rules'

function IdeaCard({ idea, focused, quiet, onStatus, onSource, onCreateDraft, disabled }: {
  idea: ResearchIdea
  focused: boolean
  /** Another button of the page is the next step. */
  quiet: boolean
  onStatus: (status: IdeaStatus) => void
  onSource: () => void
  onCreateDraft: () => void
  disabled: boolean
}) {
  const { m: { research, studio } } = useI18n()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (focused) heading.current?.focus() }, [focused])
  return (
    <Card className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 ref={heading} tabIndex={-1} className="break-words text-card-title">{idea.title}</h3>
          <p className="break-words text-label text-text-secondary">{idea.niche}</p>
          {(idea.postType || idea.used) && <div className="mt-2 flex flex-wrap gap-2">
            {idea.postType && <Badge data-tooltip={research.postTypeHint}>{studio.formats[idea.postType]}</Badge>}
            {idea.used && <Badge data-tooltip={research.usedHint}>{research.used}</Badge>}
          </div>}
        </div>
        <NativeSelect className="min-w-36" aria-label={`${research.status} · ${idea.title}`} value={idea.status} disabled={disabled}
          onChange={(event) => onStatus(ideaStatus.parse(event.target.value))}>
          {IDEA_STATUSES.map((status) => <option key={status} value={status}>{research.statuses[status]}</option>)}
        </NativeSelect>
      </div>
      <p className="whitespace-pre-wrap break-words">{idea.evidence}</p>
      <div className="mt-auto flex flex-wrap gap-2">
        <Button variant={quiet ? 'secondary' : 'primary'} onClick={onCreateDraft}>{research.createDraft}</Button>
        <Button variant="ghost" title={idea.sourceUrl} onClick={onSource}>
          <ExternalLink aria-hidden />{research.openSource}
        </Button>
      </div>
    </Card>
  )
}

export function ResearchPage({ workspaceId, onChanged, onCreateDraft, onOpenAgent, onOpenStrategy }: {
  workspaceId: string
  /** An idea was saved or changed its status. */
  onChanged: () => void
  onCreateDraft: (idea: ResearchIdea) => void; onOpenAgent: () => void; onOpenStrategy: () => void
}) {
  const { m: { research, notes: { research: notes } } } = useI18n()
  const [ideas, setIdeas] = useState<ResearchIdea[]>()
  /** The next step is in Strategy, so the buttons below step back. */
  const [blocked, setBlocked] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState('')
  const [niche, setNiche] = useState('')
  const [status, setStatus] = useState<IdeaStatus | ''>('')
  const [focused, setFocused] = useState<string>()
  const [updating, setUpdating] = useState<string>()
  const [error, setError] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let active = true
    void window.socialith.listResearchIdeas(workspaceId).then((value) => {
      if (active) setIdeas(value)
    }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [workspaceId, attempt])
  useKeepPage(editing)
  usePageShown(() => setAttempt((value) => value + 1))

  function clearFilters(): void {
    setQuery('')
    setStatus('')
    setNiche('')
  }

  function upsert(idea: ResearchIdea): void {
    setIdeas((current = []) => current.some(({ id }) => id === idea.id)
      ? current.map((item) => item.id === idea.id ? idea : item)
      : [idea, ...current])
    onChanged()
  }

  async function changeStatus(id: string, next: IdeaStatus): Promise<void> {
    if (updating) return
    setUpdating(id)
    setError(false)
    try {
      upsert(await window.socialith.setResearchIdeaStatus(workspaceId, id, next))
    } catch {
      setError(true)
    } finally {
      setUpdating(undefined)
    }
  }

  if (!ideas) return error ? <div className="grid justify-items-start gap-3">
    <p role="alert" className="text-danger">{research.operationFailed}</p>
    <Button variant="secondary" onClick={() => { setError(false); setAttempt((value) => value + 1) }}>{research.retry}</Button>
  </div> : <Skeleton label={research.loading} rows={5} className="[&>div]:h-10" />

  const niches = new Map(ideas.map((idea) => [normalizeResearchText(idea.niche), idea.niche]))
  const visible = filterResearchIdeas(ideas, query, niche, status)

  return (
    <section className="space-y-5">
      <IdeaProposals workspaceId={workspaceId} ideaCount={ideas.length} onSaved={upsert} onBlocked={setBlocked} onOpenAgent={onOpenAgent} onOpenStrategy={onOpenStrategy} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <h2 className="text-section-title">{notes.ideas}</h2>
          <InfoNote about={notes.ideas}>
            {IDEA_STATUSES.map((value) => <p key={value}><span className="font-medium">{research.statuses[value]}</span>: {notes.statuses[value]}</p>)}
          </InfoNote>
        </div>
        {!editing && <Button variant="secondary" onClick={() => { setEditing(true); setSaved(false); setFocused(undefined) }}>
          <Plus aria-hidden />{research.addIdea}
        </Button>}
      </div>
      {editing && <IdeaForm workspaceId={workspaceId} onClose={() => setEditing(false)}
        onSaved={(idea) => { upsert(idea); clearFilters(); setEditing(false); setSaved(true); setFocused(idea.id) }}
        onOpen={(idea) => { upsert(idea); clearFilters(); setFocused(idea.id) }} />}
      {error && <p role="alert" className="text-danger">{research.operationFailed}</p>}
      {saved && <p role="status" className="text-success">{research.saved}</p>}
      {/* No button here: the next step is the one of the card above. */}
      {ideas.length === 0 && !editing && <Card className="flex items-start gap-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-button border bg-surface-raised text-text-secondary"><Lightbulb aria-hidden className="size-5" /></span>
        <div className="min-w-0">
          <h3 className="text-card-title">{research.empty}</h3>
          <p className="text-text-secondary">{notes.emptyBody}</p>
        </div>
      </Card>}
      {ideas.length > 0 && <>
        {showFilters(ideas.length, query, niche, status) && <div className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-[minmax(0,2fr)_1fr_1fr]">
          <label className="grid gap-1 text-label">
            {research.search}
            <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <label className="grid gap-1 text-label">
            {research.niche}
            <NativeSelect value={niche} onChange={(event) => setNiche(event.target.value)}>
              <option value="">{research.allNiches}</option>
              {[...niches].map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </NativeSelect>
          </label>
          <label className="grid gap-1 text-label">
            {research.status}
            <NativeSelect value={status} onChange={(event) => setStatus(event.target.value ? ideaStatus.parse(event.target.value) : '')}>
              <option value="">{research.allStatuses}</option>
              {IDEA_STATUSES.map((value) => <option key={value} value={value}>{research.statuses[value]}</option>)}
            </NativeSelect>
          </label>
        </div>}
        {visible.length ? <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-3">
          {visible.map((idea) => <li key={idea.id} className="min-w-0">
            <IdeaCard idea={idea} focused={focused === idea.id} quiet={blocked} disabled={Boolean(updating)} onCreateDraft={() => onCreateDraft(idea)}
              onStatus={(next) => void changeStatus(idea.id, next)} onSource={() => {
                setError(false)
                void window.socialith.openExternal(idea.sourceUrl).catch(() => setError(true))
              }} />
          </li>)}
        </ul> : <Card className="flex flex-wrap items-center gap-3">
          <p role="status">{research.noResults}</p>
          <Button variant="secondary" onClick={clearFilters}>{research.clearFilters}</Button>
        </Card>}
      </>}
    </section>
  )
}
