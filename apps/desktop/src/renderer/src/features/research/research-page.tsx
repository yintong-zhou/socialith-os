import { ExternalLink, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import { filterResearchIdeas, IDEA_STATUSES, ideaStatus, normalizeResearchText, type IdeaStatus, type ResearchIdea } from '../../../../shared/research'
import { IdeaForm } from './idea-form'

function IdeaCard({ idea, focused, onStatus, onSource, disabled }: {
  idea: ResearchIdea
  focused: boolean
  onStatus: (status: IdeaStatus) => void
  onSource: () => void
  disabled: boolean
}) {
  const { m: { research } } = useI18n()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (focused) heading.current?.focus() }, [focused])
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 ref={heading} tabIndex={-1} className="break-words text-section-title">{idea.title}</h2>
          <p className="break-words text-label text-text-secondary">{idea.niche}</p>
        </div>
        <NativeSelect aria-label={`${research.status} · ${idea.title}`} value={idea.status} disabled={disabled}
          onChange={(event) => onStatus(ideaStatus.parse(event.target.value))}>
          {IDEA_STATUSES.map((status) => <option key={status} value={status}>{research.statuses[status]}</option>)}
        </NativeSelect>
      </div>
      <p className="whitespace-pre-wrap break-words">{idea.evidence}</p>
      <Button variant="secondary" title={idea.sourceUrl} onClick={onSource}>
        <ExternalLink aria-hidden />{research.openSource}
      </Button>
    </Card>
  )
}

export function ResearchWorkspaceForm({ onCreate, onCancel }: { onCreate: (name: string) => Promise<void>; onCancel?: () => void }) {
  const { m } = useI18n()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  return (
    <Card>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault()
        if (busy || !name.trim()) return
        setBusy(true)
        setError(false)
        void onCreate(name.trim()).catch(() => setError(true)).finally(() => setBusy(false))
      }}>
        <label className="grid max-w-full gap-1 text-label">
          {m.mcp.workspaceName}
          <Input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} disabled={busy} />
        </label>
        <Button type="submit" disabled={busy || !name.trim()} loading={busy}>{m.mcp.createWorkspace}</Button>
        {onCancel && <Button variant="ghost" onClick={onCancel} disabled={busy}>{m.research.cancel}</Button>}
        {error && <p role="alert" className="basis-full text-danger">{m.research.operationFailed}</p>}
      </form>
    </Card>
  )
}

export function ResearchPage({ workspaceId, onAddWorkspace, workspaceForm }: {
  workspaceId: string; onAddWorkspace: () => void; workspaceForm?: ReactNode
}) {
  const { m } = useI18n()
  const { research } = m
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
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-page-title">{m.nav.research}</h1>
        <div className="flex flex-wrap gap-2">
          {!workspaceForm && <Button variant="secondary" onClick={onAddWorkspace}>{research.newWorkspace}</Button>}
          {ideas && !editing && <Button onClick={() => { setEditing(true); setSaved(false); setFocused(undefined) }}>
            <Plus aria-hidden />{research.addIdea}
          </Button>}
        </div>
      </header>
      {workspaceForm}
      {editing && <IdeaForm workspaceId={workspaceId} onClose={() => setEditing(false)}
        onSaved={(idea) => { upsert(idea); clearFilters(); setEditing(false); setSaved(true); setFocused(idea.id) }}
        onOpen={(idea) => { upsert(idea); clearFilters(); setFocused(idea.id) }} />}
      {error && <p role="alert" className="text-danger">{research.operationFailed}</p>}
      {saved && <p role="status" className="text-success">{research.saved}</p>}
      {!ideas && (error ? <Button variant="secondary" onClick={() => { setError(false); setAttempt((value) => value + 1) }}>
        {research.retry}
      </Button> : <p role="status">{research.loading}</p>)}
      {ideas?.length === 0 && <Card><p className="text-text-secondary">{research.empty}</p></Card>}
      {Boolean(ideas?.length) && <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_1fr_1fr]">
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
        {visible.length ? <ul className="grid gap-3">
          {visible.map((idea) => <li key={idea.id}>
            <IdeaCard idea={idea} focused={focused === idea.id} disabled={Boolean(updating)}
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
