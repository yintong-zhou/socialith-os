import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { controlClass, Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import { IDEA_LIMITS, IDEA_STATUSES, ideaStatus, type IdeaInput, type ResearchIdea } from '../../../../shared/research'
import { PostTypeSelect } from './post-type-select'

const emptyIdea: IdeaInput = { title: '', sourceUrl: '', niche: '', evidence: '', status: 'saved', postType: null }

export function IdeaForm({ workspaceId, onSaved, onOpen, onClose }: {
  workspaceId: string
  onSaved: (idea: ResearchIdea) => void
  onOpen: (idea: ResearchIdea) => void
  onClose: () => void
}) {
  const { m: { research, studio, plan, notes: { research: notes, create } } } = useI18n()
  const id = useId()
  const [fields, setFields] = useState(emptyIdea)
  const [busy, setBusy] = useState(false)
  const [duplicate, setDuplicate] = useState<ResearchIdea>()
  const [error, setError] = useState<'invalidSource' | 'operationFailed'>()

  function change<K extends keyof IdeaInput>(key: K, value: IdeaInput[K]): void {
    setFields((current) => ({ ...current, [key]: value }))
    setDuplicate(undefined)
    setError(undefined)
  }

  async function save(): Promise<void> {
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      const result = await window.socialith.addResearchIdea(workspaceId, fields)
      if (result.kind === 'created') onSaved(result.idea)
      if (result.kind === 'duplicate') setDuplicate(result.idea)
      if (result.kind === 'invalidSource') setError('invalidSource')
    } catch {
      setError('operationFailed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void save() }}>
        <h3 className="text-card-title">{research.addIdea}</h3>
        <div className="grid gap-3 @lg:grid-cols-2">
          <label className="grid min-w-0 gap-1 text-label">
            {research.title}
            <Input required maxLength={IDEA_LIMITS.title} value={fields.title} onChange={(event) => change('title', event.target.value)} disabled={busy} />
          </label>
          <label className="grid min-w-0 gap-1 text-label">
            {research.source}
            <Input required type="url" maxLength={2048} value={fields.sourceUrl} aria-invalid={error === 'invalidSource'}
              onChange={(event) => change('sourceUrl', event.target.value)} disabled={busy} />
          </label>
          <div className="grid min-w-0 gap-1">
            <div className="flex items-center gap-1">
              <label htmlFor={id + '-niche'} className="text-label">{research.niche}</label>
              <InfoNote about={research.niche}><p>{notes.niche}</p></InfoNote>
            </div>
            <Input id={id + '-niche'} required maxLength={IDEA_LIMITS.niche} value={fields.niche} onChange={(event) => change('niche', event.target.value)} disabled={busy} />
          </div>
          <label className="grid min-w-0 content-between gap-1 text-label">
            {research.status}
            <NativeSelect value={fields.status} onChange={(event) => change('status', ideaStatus.parse(event.target.value))} disabled={busy}>
              {IDEA_STATUSES.map((status) => <option key={status} value={status}>{research.statuses[status]}</option>)}
            </NativeSelect>
          </label>
          <div className="grid min-w-0 gap-1">
            <div className="flex items-center gap-1">
              <label htmlFor={id + '-type'} className="text-label">{plan.postType}</label>
              <InfoNote about={plan.postType}><p>{create.format}</p></InfoNote>
            </div>
            <PostTypeSelect id={id + '-type'} value={fields.postType ?? null} disabled={busy} onChange={(postType) => change('postType', postType)} />
          </div>
        </div>
        <div className="grid gap-1">
          <div className="flex items-center gap-1">
            <label htmlFor={id + '-evidence'} className="text-label">{research.evidence}</label>
            <InfoNote about={research.evidence}><p>{notes.evidence}</p></InfoNote>
          </div>
          <textarea id={id + '-evidence'} className={`${controlClass} h-auto min-h-24 resize-y px-3 py-2`} required maxLength={4000} value={fields.evidence}
            onChange={(event) => change('evidence', event.target.value)} disabled={busy} />
        </div>
        {error && <p role="alert" className="text-danger">{research[error]}</p>}
        {duplicate && <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="min-w-0 break-words">{research.duplicate} {duplicate.title}</p>
          <Button variant="secondary" onClick={() => onOpen(duplicate)}>{research.openExisting}</Button>
        </div>}
        <div className="flex gap-2">
          <Button type="submit" disabled={busy || !fields.title.trim() || !fields.niche.trim() || !fields.evidence.trim()} loading={busy}>
            {busy ? studio.saving : research.save}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>{research.cancel}</Button>
        </div>
      </form>
    </Card>
  )
}
