import { Download, Plus } from 'lucide-react'
import { useEffect, useEffectEvent, useId, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { useKeepPage, usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { intlLocale, useI18n } from '@/i18n'
import { postState, type EditorialEntry, type PostState } from '../../../../shared/editorial'
import type { DraftFields, StudioAsset, StudioDraft, StudioError, StudioLibrary, StudioResult, StudioVersion } from '../../../../shared/studio'
import type { PlanSlot } from '../../../../shared/plan'
import type { ResearchReference } from '../../../../shared/research'
import type { StudioRenderInput } from '../../../../shared/studio-render'
import { SlotSummary, StateBadge } from '@/features/editorial/plan-slot'
import { AiImagePanel } from './ai-image'
import { AssetPanel } from './asset-panel'
import { DraftForm } from './draft-form'
import { PhonePreview } from './phone-preview'
import { RenderForm } from './render-form'
import { RenderProvenance } from './render-provenance'

type StudioNavigation = { leave: (next: () => void) => void; begin: (start: DraftStart) => void }
/** What a new draft starts from, linked by the first save, or the saved draft to open. */
export type DraftStart = { idea?: ResearchReference; slot?: PlanSlot; draftId?: string }
const emptyDraft: DraftFields = { platform: 'instagram', caption: '', script: '', format: null, assetIds: [] }
/** The post type of the slot, else of the idea, is a starting point, not an edit: leaving an untouched draft asks nothing. */
const blankDraft = ({ slot, idea }: DraftStart): DraftFields => ({ ...emptyDraft, format: slot?.postType ?? idea?.postType ?? null })

function draftFields({ platform, caption, script, format, assetIds }: DraftFields): DraftFields {
  return { platform, caption, script, format, assetIds }
}

function UnsavedDialog({ dirty, aiWork, busy, onSave, onDiscard, onStay }: {
  dirty: boolean; aiWork: boolean; busy: boolean; onSave: () => void; onDiscard: () => void; onStay: () => void
}) {
  const { m: { studio } } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return (
    <dialog ref={dialog} onCancel={onStay} aria-labelledby="unsaved-title"
      className="m-auto max-w-[calc(100%-2rem)] rounded-dialog border bg-surface p-5 text-text backdrop:bg-black/50">
      <h2 id="unsaved-title" className="mb-4 text-section-title">{busy ? studio.stillWorking : dirty ? studio.unsaved : studio.aiPending}</h2>
      {!busy && aiWork && <p className="mb-4 max-w-prose text-text-secondary">{studio.aiLost}</p>}
      <div className="flex flex-wrap gap-2">
        {!busy && dirty && <Button onClick={onSave}>{studio.saveAndContinue}</Button>}
        {!busy && <Button variant="secondary" onClick={onDiscard}>{dirty ? studio.discard : studio.dropAi}</Button>}
        <Button variant="ghost" onClick={onStay}>{studio.stay}</Button>
      </div>
    </dialog>
  )
}

export function WorkspaceForm({ onCreate, onCancel }: { onCreate: (name: string) => Promise<void>; onCancel?: () => void }) {
  const { m: { studio } } = useI18n()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <form className="flex max-w-lg flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault()
      if (busy || !name.trim()) return
      setBusy(true)
      setFailed(false)
      void onCreate(name.trim()).catch(() => setFailed(true)).finally(() => setBusy(false))
    }}>
      <label className="grid min-w-0 flex-1 basis-44 gap-1 text-label">
        {studio.workspaceName}
        <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} disabled={busy} required />
      </label>
      <Button type="submit" disabled={busy || !name.trim()} loading={busy}>{busy ? studio.saving : studio.createWorkspace}</Button>
      {onCancel && <Button variant="ghost" disabled={busy} onClick={onCancel}>{studio.cancel}</Button>}
      {failed && <p className="basis-full text-danger" role="alert">{studio.errors.operationFailed}</p>}
    </form>
  )
}

export function ContentStudio({
  workspaceId, workspaceName, refresh, onCreate, onReview, initialStart
}: {
  workspaceId: string; workspaceName: string
  /** Changes when a review closes: it can have changed the state of a draft, or archived it. */
  refresh: number
  onCreate: (name: string) => Promise<void>; onReview: (id: string) => void
  /** A new object starts a new draft or opens the named one, also when the page is already open with another one. */
  initialStart?: DraftStart
}) {
  const { m } = useI18n()
  const [adding, setAdding] = useState(false)
  const [start, setStart] = useState(initialStart ?? {})
  const editor = useRef<StudioNavigation>(null)
  const begun = useRef(initialStart)
  useEffect(() => {
    if (!initialStart || initialStart === begun.current) return
    begun.current = initialStart
    if (editor.current) editor.current.begin(initialStart)
    else { setStart(initialStart); setAdding(false) }
  }, [initialStart])

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <h1 className="text-page-title">{m.nav.contentStudio}</h1>
          <InfoNote about={m.nav.contentStudio}><p>{m.notes.create.studio}</p></InfoNote>
        </div>
        {workspaceId && !adding && (
          <Button variant="secondary" onClick={() => {
            if (editor.current) editor.current.leave(() => setAdding(true))
            else setAdding(true)
          }}><Plus aria-hidden />{m.studio.newWorkspace}</Button>
        )}
      </header>
      {!workspaceId || adding ? (
        <div className="space-y-3">
          {!workspaceId && <p className="text-text-secondary">{m.studio.noWorkspace}</p>}
          <WorkspaceForm onCreate={async (name) => { await onCreate(name); setAdding(false) }}
            onCancel={workspaceId ? () => setAdding(false) : undefined} />
        </div>
      ) : <WorkspaceStudio key={workspaceId} workspaceId={workspaceId} workspaceName={workspaceName} refresh={refresh} ref={editor} onReview={onReview}
        start={start} onStartChange={setStart} />}
    </div>
  )
}

type Selection = { id: string; versions: StudioVersion[] }
type Operation = 'open' | 'save' | 'import' | 'template' | 'export' | 'render'

function WorkspaceStudio({ workspaceId, workspaceName, refresh, ref, onReview, start, onStartChange }: {
  workspaceId: string; workspaceName: string; refresh: number; ref: Ref<StudioNavigation>; onReview: (id: string) => void
  start: DraftStart; onStartChange: (start: DraftStart) => void
}) {
  const { locale, m: { studio, editorial, plan, research, status: states, notes: { create: notes } } } = useI18n()
  const draftsId = useId()
  const blank = blankDraft(start)
  const [library, setLibrary] = useState<StudioLibrary>()
  const [entries, setEntries] = useState<EditorialEntry[]>([])
  const [loadError, setLoadError] = useState<StudioError>()
  const [attempt, setAttempt] = useState(0)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [fields, setFields] = useState<DraftFields>(blank)
  const [viewing, setViewing] = useState<StudioVersion | null>(null)
  const [newerVersions, setNewerVersions] = useState<StudioVersion[]>()
  const [pending, setPending] = useState<Operation>()
  const [error, setError] = useState<StudioError>()
  const [status, setStatus] = useState('')
  const [continuation, setContinuation] = useState<(() => void) | null>(null)
  const [renderCount, setRenderCount] = useState(0)
  /** The AI panels report on their own, so none clears the work of another. */
  const [textWork, setTextWork] = useState(false)
  const [sceneWork, setSceneWork] = useState(false)
  const [imageWork, setImageWork] = useState(false)
  const aiWork = textWork || sceneWork || imageWork
  const [scenesRunning, setScenesRunning] = useState(false)
  const [voiceRunning, setVoiceRunning] = useState(false)
  /** Changes with the draft being edited, not with its first save: that one must not end an AI run. */
  const [editing, setEditing] = useState(0)
  const preview = useRef<HTMLElement>(null)
  const busy = useRef(false)
  const latest = selection?.versions[0]
  const idea = selection ? library?.draftIdeas[selection.id] : start.idea
  const slot = selection ? library?.draftSlots[selection.id] : start.slot
  const dirty = JSON.stringify(fields) !== JSON.stringify(latest ? draftFields(latest) : blank)
  // The idea or slot of a new draft is linked by the first save: until then only this page knows it.
  useKeepPage(dirty || pending !== undefined || aiWork || Boolean(start.idea || start.slot))
  usePageShown(() => setAttempt((value) => value + 1))
  const version = viewing ?? latest
  const activeFields = viewing ?? fields

  const loaded = useEffectEvent((read: StudioLibrary) => {
    setLibrary(read)
    if (!library) { if (start.draftId) openDraft(start.draftId) }
    // The open draft was archived. Unsaved work stays on screen: saving it says what happened.
    else if (selection && !dirty && !aiWork && !busy.current && !read.drafts.some(({ id }) => id === selection.id)) {
      newDraft({})
      setStatus(editorial.draftArchived)
    }
  })
  // Later readings only refresh the lists: when one fails, the editor stays as it is.
  const failed = useEffectEvent((code: StudioError) => { if (!library) setLoadError(code) })
  useEffect(() => {
    let active = true
    void Promise.all([window.socialith.readStudioLibrary(workspaceId), window.socialith.listEditorialCalendar(workspaceId)]).then(([read, calendar]) => {
      if (!active) return
      if (calendar.ok) setEntries(calendar.value)
      if (read.ok) loaded(read.value)
      else failed(read.error)
    }).catch(() => { if (active) failed('operationFailed') })
    return () => { active = false }
  }, [workspaceId, attempt, refresh])

  useEffect(() => {
    if (renderCount > 0) preview.current?.focus()
  }, [renderCount])

  function leave(next: () => void): void {
    if (dirty || aiWork || busy.current) setContinuation(() => next)
    else next()
  }
  useImperativeHandle(ref, () => ({
    leave,
    begin: (next) => {
      if (!next.draftId) leave(() => newDraft(next))
      else if (next.draftId !== selection?.id) openDraft(next.draftId)
    }
  }))

  function newDraft(next: DraftStart): void {
    setSelection(null)
    onStartChange(next)
    setFields(blankDraft(next))
    setViewing(null)
    setNewerVersions(undefined)
    setError(undefined)
    setStatus('')
    setEditing((value) => value + 1)
  }

  async function run<T>(operation: Operation, action: () => Promise<StudioResult<T>>): Promise<T | undefined> {
    if (busy.current) return
    busy.current = true
    setPending(operation)
    setError(undefined)
    setStatus('')
    try {
      const result = await action()
      if (result.ok) return result.value
      setError(result.error)
    } catch {
      setError('operationFailed')
    } finally {
      busy.current = false
      setPending(undefined)
    }
  }

  function openDraft(id: string): void {
    leave(() => {
      if (!id) { newDraft({}); return }
      void run('open', () => window.socialith.readStudioVersions(workspaceId, id)).then((versions) => {
        if (!versions?.[0]) return
        setSelection({ id, versions })
        onStartChange({})
        setFields(draftFields(versions[0]))
        setViewing(null)
        setNewerVersions(undefined)
        setEditing((value) => value + 1)
      })
    })
  }

  async function save(): Promise<boolean> {
    const ref = selection && latest ? { id: selection.id, versionId: latest.id } : null
    const saved = await run('save', async () => {
      const result = await window.socialith.saveStudioDraft(workspaceId, ref, fields, start.idea?.id, start.slot?.id)
      // Keep the text: the next save stores the draft without the slot.
      if (!result.ok && result.error === 'slotUnavailable') onStartChange({ idea: start.idea })
      return result
    })
    if (!saved) return false
    setLibrary((previous) => previous && {
      ...previous,
      drafts: [saved, ...previous.drafts.filter(({ id }) => id !== saved.id)],
      draftIdeas: start.idea ? { ...previous.draftIdeas, [saved.id]: start.idea } : previous.draftIdeas,
      draftSlots: start.slot ? { ...previous.draftSlots, [saved.id]: { ...start.slot, draftId: saved.id } } : previous.draftSlots
    })
    setSelection({ id: saved.id, versions: [saved.version, ...(selection?.versions ?? [])] })
    onStartChange({})
    setFields(draftFields(saved.version))
    setViewing(null)
    setNewerVersions(undefined)
    setStatus(studio.saved)
    // The new version changes the state of the post.
    setAttempt((value) => value + 1)
    return true
  }

  function loadLatest(): void {
    if (!selection) return
    void run('open', () => window.socialith.readStudioVersions(workspaceId, selection.id)).then((versions) => {
      if (!versions?.[0]) return
      setNewerVersions(versions)
      setViewing(versions[0])
    })
  }

  const exportPackage = (): void => {
    if (!selection || !version) return
    void run('export', () => window.socialith.exportStudioPackage(workspaceId, selection.id, version.id)).then((result) => {
      if (result) setStatus(studio.exported(result.folder))
    })
  }
  const addAsset = (added: StudioAsset): void => setLibrary((previous) => previous && {
    ...previous, assets: [added, ...previous.assets.filter(({ id }) => id !== added.id)]
  })
  const importAsset = (): void => {
    void run('import', () => window.socialith.importStudioAsset(workspaceId)).then((result) => { if (result) addAsset(result) })
  }
  const renderMedia = async (runId: string, input: StudioRenderInput): Promise<boolean> => {
    const generated = await run('render', () => window.socialith.renderStudioMedia(runId, workspaceId, input))
    if (!generated?.length) return false
    const assetIds = generated.map(({ id }) => id)
    setLibrary((previous) => previous && {
      ...previous, assets: [...generated, ...previous.assets.filter(({ id }) => !assetIds.includes(id))]
    })
    setFields((current) => ({ ...current, assetIds }))
    setRenderCount((current) => current + 1)
    setStatus(studio.render.attached)
    return true
  }
  const saveTemplate = async (name: string): Promise<boolean> => {
    const result = await run('template', () =>
      window.socialith.saveStudioTemplate(workspaceId, { name, caption: fields.caption, script: fields.script, format: fields.format }))
    if (!result) return false
    setLibrary((previous) => previous && { ...previous, templates: [...previous.templates, result] })
    setStatus(studio.templateSaved)
    return true
  }

  if (loadError) return (
    <p className="flex flex-wrap items-center gap-3 text-danger" role="alert">{studio.errors[loadError]}
      <Button variant="secondary" onClick={() => { setLoadError(undefined); setAttempt(attempt + 1) }}>{studio.retry}</Button>
    </p>
  )
  if (!library) return <Skeleton label={studio.loading} rows={8} className="[&>div]:h-10" />
  const date = new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'medium', timeStyle: 'short' })
  const disabled = pending !== undefined
  /** Unknown until the calendar has been read for this version. */
  const stateOf = ({ id, version }: Pick<StudioDraft, 'id' | 'version'>): PostState | undefined => {
    const entry = entries.find(({ draftId, versionId }) => draftId === id && versionId === version.id)
    return entry && postState(entry)
  }
  const state = selection && latest && stateOf({ id: selection.id, version: latest })

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid w-full max-w-72 gap-1 text-label">
          <div className="flex items-center gap-1">
            <label htmlFor={draftsId}>{studio.drafts}</label>
            <InfoNote about={studio.drafts}><p>{notes.drafts}</p></InfoNote>
          </div>
          <NativeSelect id={draftsId} value={selection?.id ?? ''} disabled={disabled} onChange={(event) => openDraft(event.target.value)}>
            <option value="">{library.drafts.length ? studio.newDraft : studio.noDrafts}</option>
            {library.drafts.map((draft) => {
              const { id, version } = draft
              const state = stateOf(draft)
              return <option key={id} value={id}>
                {[version.caption.trim().split('\n')[0]?.slice(0, 100) || studio.untitled, studio.version(version.number), state && states[state]].filter(Boolean).join(' · ')}
              </option>
            })}
          </NativeSelect>
        </div>
        {selection && (
          <label className="grid w-full max-w-72 gap-1 text-label">
            {studio.history}
            <NativeSelect value={viewing?.id ?? ''} disabled={disabled || Boolean(newerVersions)}
              onChange={(event) => setViewing(selection.versions.find(({ id }) => id === event.target.value) ?? null)}>
              <option value="">{studio.current} · {latest && studio.version(latest.number)}</option>
              {selection.versions.slice(1).map(({ id, number, createdAt }) =>
                <option key={id} value={id}>{studio.version(number)} · {date.format(new Date(createdAt))}</option>)}
            </NativeSelect>
          </label>
        )}
        {selection && <Button variant="secondary" disabled={disabled} onClick={() => openDraft('')}><Plus aria-hidden />{studio.newDraft}</Button>}
        {state && <span className="flex min-h-10 items-center"><StateBadge state={state} /></span>}
      </div>
      {slot && <Card className="space-y-1">
        <div className="flex items-center gap-1">
          <h2 className="text-section-title">{plan.slot}</h2>
          <InfoNote about={plan.slot}><p>{notes.slot}</p></InfoNote>
        </div>
        <p className="break-words font-medium">{slot.angle}</p>
        <p className="break-words text-text-secondary"><SlotSummary slot={slot} /></p>
        <p className="text-caption text-text-muted">{new Intl.DateTimeFormat(intlLocale[locale], {
          dateStyle: 'medium', timeStyle: 'short', timeZone: slot.planned.timeZone
        }).format(slot.planned.at)} ({slot.planned.timeZone})</p>
      </Card>}
      {idea && <Card className="space-y-2">
        <h2 className="text-section-title">{research.linkedIdea}</h2>
        <p className="break-words font-medium">{idea.title}</p>
        <p className="break-words text-text-secondary">{idea.niche}</p>
        <p className="whitespace-pre-wrap break-words">{idea.evidence}</p>
        <Button variant="secondary" title={idea.sourceUrl} onClick={() => {
          void window.socialith.openExternal(idea.sourceUrl).catch(() => setError('operationFailed'))
        }}>{research.openSource}</Button>
      </Card>}
      <div className="grid grid-cols-1 items-start gap-5 @3xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <DraftForm key={editing} workspaceId={workspaceId} fields={activeFields} idea={idea} slot={slot}
            imageIds={activeFields.assetIds.filter((id) => library.assets.some((asset) => asset.id === id && asset.mime.startsWith('image/')))}
            onChange={setFields} onAiWork={setTextWork} templates={library.templates} onSaveTemplate={saveTemplate}
            formatLocked={scenesRunning || voiceRunning} disabled={disabled} readOnly={viewing !== null} error={error} />
          {/* Hidden, not removed: looking at an older version must not end a run or drop the text of the form. */}
          {(fields.format === 'reel' || fields.format === 'carousel') && <div hidden={viewing !== null}>
            <RenderForm key={`${editing}:${fields.format}`} format={fields.format} onRender={renderMedia} draft={{ workspaceId, fields, idea, slot }}
              onScript={(script) => setFields((current) => ({ ...current, script }))} onAiWork={setSceneWork}
              aiRunning={scenesRunning} onAiRunning={setScenesRunning} voiceRunning={voiceRunning} onVoiceRunning={setVoiceRunning}
              assets={library.assets} disabled={disabled} rendering={pending === 'render'} replacing={fields.assetIds.length > 0} />
          </div>}
          {(viewing || !dirty) && <RenderProvenance version={version ?? undefined} />}
        </div>
        <div className="min-w-0 space-y-5">
          <PhonePreview workspaceId={workspaceId} workspaceName={workspaceName} fields={activeFields} assets={library.assets} />
          <AssetPanel key={`${viewing?.id ?? selection?.id ?? 'new'}:${renderCount}`} workspaceId={workspaceId} assets={library.assets}
            assetIds={activeFields.assetIds} onChange={(ids) => setFields({ ...fields, assetIds: ids })} onImport={importAsset}
            disabled={disabled} importing={pending === 'import'} readOnly={viewing !== null} previewRef={preview} />
          {/* Apart from the media panel, which starts again with each save: that would end a run. */}
          <div hidden={viewing !== null}>
            <AiImagePanel key={editing} workspaceId={workspaceId} fields={fields} slot={slot} assets={library.assets} disabled={disabled}
              onCreated={addAsset} onAttach={(id) => setFields((current) => ({ ...current, assetIds: [...current.assetIds, id] }))} onWork={setImageWork} />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t py-3">
        {!viewing && <Button disabled={disabled || !dirty} loading={pending === 'save'} onClick={() => void save()}>
          {pending === 'save' ? studio.saving : studio.save}
        </Button>}
        {selection && !viewing && <Button variant="secondary" disabled={disabled || dirty} onClick={() => onReview(selection.id)}>
          {editorial.review}
        </Button>}
        <div className="flex max-w-full items-center gap-1">
          <Button variant="secondary" className="min-w-0 shrink" disabled={disabled || !version || (dirty && !viewing)} loading={pending === 'export'}
            onClick={exportPackage}>
            {pending !== 'export' && <Download aria-hidden />}{pending === 'export' ? studio.exporting : studio.export}
          </Button>
          <InfoNote about={studio.export}><p>{notes.export}</p></InfoNote>
        </div>
        {dirty && !viewing && <p className="text-caption text-text-muted">{studio.saveBeforeExport}</p>}
        {error && (error === 'renderCancelled' ? <p className="text-text-secondary" role="status">{studio.errors[error]}</p>
          : <p className="text-danger" role="alert">{studio.errors[error]}</p>)}
        {error === 'draftChanged' && <Button variant="secondary" onClick={loadLatest}>{studio.loadLatest}</Button>}
        {newerVersions && selection && <Button variant="secondary" onClick={() => {
          setSelection({ id: selection.id, versions: newerVersions })
          setNewerVersions(undefined)
          setViewing(null)
        }}>{studio.applyMyEdits}</Button>}
        {status && <p className="text-success" role="status">{status}</p>}
      </div>
      {continuation && (
        <UnsavedDialog dirty={dirty} aiWork={aiWork} busy={disabled}
          onStay={() => setContinuation(null)}
          onDiscard={() => { setContinuation(null); continuation() }}
          onSave={() => {
            setContinuation(null)
            void save().then((saved) => { if (saved) continuation() })
          }}
        />
      )}
    </>
  )
}
