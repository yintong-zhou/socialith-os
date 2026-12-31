import { useEffect, useState, type ReactNode } from 'react'
import { useKeepPage, usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { controlClass } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { NICHE_LIMITS, type NicheDecision, type NicheSide } from '../../../../shared/niche'
import type { StudioWorkspace } from '../../../../shared/studio'
import { AssessmentView, DecisionBadge } from './niche-ui'

function Side({ side, busy, onDecide }: { side: NicheSide; busy: boolean; onDecide: (decision: NicheDecision, note: string) => void }) {
  const { locale, m } = useI18n()
  const t = m.strategy.compare
  const labels = m.strategy.editor
  const { brief } = side
  const [note, setNote] = useState(brief?.decisionNote ?? '')
  const noteId = `decision-note-${side.workspaceId}`
  // Reading the strategy in its tab must not lose the note.
  useKeepPage(note.trim() !== (brief?.decisionNote ?? ''))
  const row = (label: string, value: ReactNode) => (
    <div className="grid gap-1 border-t pt-3"><dt className="text-label text-text-secondary">{label}</dt><dd className="text-sm break-words whitespace-pre-wrap">{value}</dd></div>
  )
  return (
    <section className="grid min-w-0 content-start gap-3 rounded-card border border-border p-4" aria-labelledby={`side-${side.workspaceId}`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`side-${side.workspaceId}`} className="text-card-title break-words">{side.workspaceName}</h3>
        {brief && <DecisionBadge decision={brief.decision} />}
      </header>
      {!brief ? <p className="text-sm text-text-secondary">{t.noBrief}</p> : <>
        <dl className="grid gap-3">
          {row(labels.niche, brief.niche)}
          {row(labels.audience, brief.audience)}
          {row(labels.positioning, brief.positioning)}
          {row(labels.voice, brief.voice)}
          {row(labels.pillars, <ul className="list-disc pl-5">{brief.pillars.map((pillar) => <li key={pillar}>{pillar}</li>)}</ul>)}
          {row(labels.formats, <ul className="grid gap-1">{brief.formats.map((format) => (
            <li key={format.name}><span className="font-medium">{format.name}</span> · <span className="text-text-secondary">{format.cadence}</span>
              <span className="block text-text-secondary">{format.description}</span></li>
          ))}</ul>)}
          {row(t.research, side.competitorCount === null ? t.noResearch : t.competitors(side.competitorCount))}
          {row(labels.storedAssessment, brief.assessment ? <AssessmentView assessment={brief.assessment} compact /> : t.noAssessment)}
        </dl>
        {brief.decidedAt && <p className="text-caption text-text-secondary">{t.decidedAt(new Date(brief.decidedAt).toLocaleString(intlLocale[locale]))}</p>}
      </>}
      <div className="grid gap-2 border-t pt-3">
        <div className="flex items-center gap-1">
          <label htmlFor={noteId} className="text-label">{t.note}</label>
          <InfoNote about={labels.decision}><p>{m.notes.strategy.decision}</p></InfoNote>
        </div>
        <textarea id={noteId} className={cn(controlClass, 'h-auto min-h-20 resize-y px-3 py-2')} maxLength={NICHE_LIMITS.decisionNote}
          value={note} disabled={!brief || busy} onChange={(event) => setNote(event.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={!brief || busy} onClick={() => onDecide('go', note)}>{t.go}</Button>
          <Button variant="secondary" disabled={!brief || busy} onClick={() => onDecide('no_go', note)}>{t.noGo}</Button>
          <Button variant="ghost" disabled={!brief || busy || brief.decision === 'undecided'} onClick={() => onDecide('undecided', note)}>{t.reset}</Button>
        </div>
      </div>
    </section>
  )
}

/** The pilot's two niches side by side. Its tab needs two workspaces. Go/no-go is an operator action only; no agent or MCP tool can set it. */
export function CompareNiches({ workspaces, workspaceId, onDecided }: {
  workspaces: StudioWorkspace[]; workspaceId: string; onDecided: () => void
}) {
  const { m } = useI18n()
  const t = m.strategy.compare
  const [first, setFirst] = useState(workspaceId)
  const [second, setSecond] = useState(() => workspaces.find(({ id }) => id !== workspaceId)?.id ?? '')
  const [sides, setSides] = useState<[NicheSide, NicheSide]>()
  const [busy, setBusy] = useState<string>()
  const [message, setMessage] = useState<'decisionSaved' | 'decisionError' | 'error'>()
  const [refresh, setRefresh] = useState(0)
  usePageShown(() => setRefresh((value) => value + 1))
  const ready = Boolean(first && second && first !== second)
  // Sides of an earlier pair stay hidden until the new pair loads.
  const shown = sides?.[0].workspaceId === first && sides[1].workspaceId === second ? sides : undefined

  useEffect(() => {
    if (!ready) return
    let active = true
    void window.socialith.compareNiches(first, second).then((value) => { if (active) setSides(value) })
      .catch(() => { if (active) setMessage('error') })
    return () => { active = false }
  }, [first, second, ready, refresh])

  async function decide(side: NicheSide, decision: NicheDecision, note: string) {
    setBusy(side.workspaceId)
    setMessage(undefined)
    try {
      const brief = await window.socialith.setNicheDecision(side.workspaceId, { decision, note: note.trim() })
      setSides((current) => current?.map((item) => item.workspaceId === side.workspaceId ? { ...item, brief } : item) as [NicheSide, NicheSide])
      onDecided()
      setMessage('decisionSaved')
    } catch { setMessage('decisionError') }
    finally { setBusy(undefined) }
  }

  const select = (label: string, value: string, onChange: (id: string) => void) => (
    <label className="grid min-w-0 gap-1 text-label">{label}
      <NativeSelect className="w-full" value={value} onChange={(event) => { setMessage(undefined); onChange(event.target.value) }}>
        {workspaces.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </NativeSelect>
    </label>
  )
  return (
    <Card className="grid min-w-0 grid-cols-1 gap-4">
      <div className="flex items-center gap-1"><h2 className="text-section-title">{t.heading}</h2><InfoNote about={t.heading}><p>{t.hint}</p></InfoNote></div>
      <div className="grid gap-3 @md:grid-cols-2">
        {select(t.first, first, setFirst)}
        {select(t.second, second, setSecond)}
      </div>
      {!ready && <p className="text-sm text-warning">{t.same}</p>}
      <div aria-live="polite" className="empty:absolute">
        {message && <p role={message === 'decisionSaved' ? 'status' : 'alert'}
          className={cn('text-sm', message === 'decisionSaved' ? 'text-success' : 'text-danger')}>{t[message]}</p>}
      </div>
      {ready && !shown && message !== 'error' && <Skeleton label={t.loading} rows={6} className="[&>div]:h-8" />}
      {ready && shown && <div className="grid gap-4 @2xl:grid-cols-2">
        {shown.map((side) => <Side key={`${side.workspaceId}-${side.brief?.updatedAt ?? 0}`} side={side} busy={busy !== undefined}
          onDecide={(decision, note) => void decide(side, decision, note)} />)}
      </div>}
    </Card>
  )
}
