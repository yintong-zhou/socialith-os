import { ExternalLink, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useKeepPage, usePageShown } from '@/components/layout/kept-pages'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { useI18n } from '@/i18n'
import { filterResearchIdeas, IDEA_STATUSES, ideaStatus, normalizeResearchText, type IdeaStatus, type ResearchIdea } from '../../../../shared/research'
import { IdeaForm } from './idea-form'
import { IdeaProposals } from './idea-proposals'
import { CompetitorPanel } from './competitor-panel'

function IdeaCard({ idea, focused, onStatus, onSource, onCreateDraft, disabled }: {
  idea: ResearchIdea
  focused: boolean
  onStatus: (status: IdeaStatus) => void
  onSource: () => void
  onCreateDraft: () => void
  disabled: boolean
}) {
  const { m: { research } } = useI18n()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (focused) heading.current?.focus() }, [focused])
  return (
    <Card className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 ref={heading} tabIndex={-1} className="break-words text-section-title">{idea.title}</h2>
          <p className="break-words text-label text-text-secondary">{idea.niche}</p>
          {idea.used && <Badge className="mt-2" data-tooltip={research.usedHint}>{research.used}</Badge>}
        </div>
        <NativeSelect className="min-w-36" aria-label={`${research.status} · ${idea.title}`} value={idea.status} disabled={disabled}
          onChange={(event) => onStatus(ideaStatus.parse(event.target.value))}>
          {IDEA_STATUSES.map((status) => <option key={status} value={status}>{research.statuses[status]}</option>)}
        </NativeSelect>
      </div>
      <p className="whitespace-pre-wrap break-words">{idea.evidence}</p>
      <div className="mt-auto flex flex-wrap gap-2">
        <Button onClick={onCreateDraft}>{research.createDraft}</Button>
        <Button variant="secondary" title={idea.sourceUrl} onClick={onSource}>
          <ExternalLink aria-hidden />{research.openSource}
        </Button>
      </div>
    </Card>
  )
}

export function ResearchPage({ workspaceId, onAddWorkspace, workspaceForm, onCreateDraft, onOpenAgent, onOpenStrategy }: {
  onOpenAgent: () => void; onOpenStrategy: () => void
  workspaceId: string; onAddWorkspace: () => void; workspaceForm?: ReactNode; onCreateDraft: (idea: ResearchIdea) => void
}) {
  const { m: { research } } = useI18n()
  const [ideas, setIdeas] = useState<ResearchIdea[]>()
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

  const niches = new Map(ideas?.map((idea) => [normalizeResearchText(idea.niche), idea.niche]))
  const visible = filterResearchIdeas(ideas ?? [], query, niche, status)

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap justify-end gap-2">
        {!workspaceForm && <Button variant="secondary" onClick={onAddWorkspace}>{research.newWorkspace}</Button>}
        {ideas && !editing && <Button onClick={() => { setEditing(true); setSaved(false); setFocused(undefined) }}>
          <Plus aria-hidden />{research.addIdea}
        </Button>}
      </div>
      {workspaceForm}
      <CompetitorPanel workspaceId={workspaceId} onOpenAgent={onOpenAgent} />
      {ideas && <IdeaProposals workspaceId={workspaceId} ideaCount={ideas.length} onSaved={upsert} onOpenAgent={onOpenAgent} onOpenStrategy={onOpenStrategy} />}
      {editing && <IdeaForm workspaceId={workspaceId} onClose={() => setEditing(false)}
        onSaved={(idea) => { upsert(idea); clearFilters(); setEditing(false); setSaved(true); setFocused(idea.id) }}
        onOpen={(idea) => { upsert(idea); clearFilters(); setFocused(idea.id) }} />}
      {error && <p role="alert" className="text-danger">{research.operationFailed}</p>}
      {saved && <p role="status" className="text-success">{research.saved}</p>}
      {!ideas && (error ? <Button variant="secondary" onClick={() => { setError(false); setAttempt((value) => value + 1) }}>
        {research.retry}
      </Button> : <Skeleton label={research.loading} rows={5} className="[&>div]:h-10" />)}
      {ideas?.length === 0 && <Card><p className="text-text-secondary">{research.empty}</p></Card>}
      {Boolean(ideas?.length) && <>
        <div className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-[minmax(0,2fr)_1fr_1fr]">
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
        </div>
        {visible.length ? <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-3">
          {visible.map((idea) => <li key={idea.id} className="min-w-0">
            <IdeaCard idea={idea} focused={focused === idea.id} disabled={Boolean(updating)} onCreateDraft={() => onCreateDraft(idea)}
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
