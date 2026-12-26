import { ExternalLink } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useKeepPage, usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, controlClass } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { RunProgress } from '@/features/activity/run-progress'
import { useChoiceLabel, useCliStatus } from '@/features/agent/model-select'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { sectionChoice, type AiDefaults } from '../../../../shared/ai-defaults'
import {
  BRAND_LIMITS, BRAND_LOOKUPS, LOOKUP_RESULTS, lookupUrl,
  type BrandCheck, type BrandResearchResult, type BrandReview, type LookupResult, type SimilarName
} from '../../../../shared/brand'
import { NICHE_DECISIONS, type NicheDecision } from '../../../../shared/niche'
import { ComparisonTable, SourceLink } from './competitor-panel'

const textareaClass = cn(controlClass, 'h-auto min-h-20 resize-y px-3 py-2')

function SimilarNamesTable({ rows, onOpened }: { rows: SimilarName[]; onOpened: (ok: boolean) => void }) {
  const { m: { brand: t, competitors } } = useI18n()
  return <div>
    <table className="record-table w-full text-left text-sm">
      <caption className="pb-3 text-left font-semibold">{t.similarNames(rows.length)}</caption>
      <thead><tr>{[t.similarName, t.usedFor, competitors.evidence].map((title) =>
        <th key={title} scope="col" className="border-b p-2 text-label">{title}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) =>
        <tr key={index} className="border-b align-top">
          <th scope="row" className="p-2">{row.name}</th>
          <td data-label={t.usedFor} className="p-2">{row.usedFor}</td>
          <td data-label={competitors.evidence} className="p-2">{row.evidence}<SourceLink row={row} onOpened={onOpened} /></td>
        </tr>)}</tbody>
    </table>
  </div>
}

const toReview = ({ lookups, decision, decisionNote }: BrandCheck): BrandReview => ({ lookups, decision, decisionNote })

/** What the operator found by hand and decided. Keyed by check id, so edits never move to another check. */
function ReviewForm({ check, dirty, onDirty, onSaved, onOpened }: {
  check: BrandCheck; dirty: boolean; onDirty: (dirty: boolean) => void; onSaved: (check: BrandCheck) => void; onOpened: (ok: boolean) => void
}) {
  const { locale, m: { brand: t, studio } } = useI18n()
  const [draft, setDraft] = useState(() => toReview(check))
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<'saved' | 'saveError'>()

  function update(fields: Partial<BrandReview>): void {
    setDraft((current) => ({ ...current, ...fields }))
    setMessage(undefined)
    onDirty(true)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setMessage(undefined)
    try {
      const saved = await window.socialith.saveBrandReview(check.id, draft)
      setDraft(toReview(saved))
      onSaved(saved)
      setMessage('saved')
    } catch { setMessage('saveError') }
    finally { setSaving(false) }
  }

  return <form onSubmit={(event) => void save(event)}>
    <fieldset disabled={saving} className="grid min-w-0 grid-cols-1 gap-4">
      <div className="grid gap-1"><h3 className="text-card-title">{t.lookupsHeading}</h3><p className="text-sm text-text-secondary">{t.lookupsHint}</p></div>
      <ul className="divide-y border-y">
        {BRAND_LOOKUPS.map((lookup) => <li key={lookup} className="flex flex-wrap items-center gap-2 py-2">
          <span className="min-w-0 flex-1 basis-44 text-sm">{t.lookups[lookup]}</span>
          <Button variant="secondary" aria-label={t.openLookup(t.lookups[lookup])}
            onClick={() => void window.socialith.openExternal(lookupUrl(lookup, check.name)).then(() => onOpened(true), () => onOpened(false))}>
            <ExternalLink aria-hidden />{t.open}
          </Button>
          <NativeSelect className="w-56" aria-label={t.resultOf(t.lookups[lookup])} value={draft.lookups[lookup]}
            onChange={(event) => update({ lookups: { ...draft.lookups, [lookup]: event.target.value as LookupResult } })}>
            {LOOKUP_RESULTS.map((result) => <option key={result} value={result}>{t.results[result]}</option>)}
          </NativeSelect>
        </li>)}
      </ul>
      <label className="grid max-w-full grid-cols-1 gap-1 justify-self-start text-label">{t.decision}
        <NativeSelect className="w-56" value={draft.decision} onChange={(event) => update({ decision: event.target.value as NicheDecision })}>
          {NICHE_DECISIONS.map((decision) => <option key={decision} value={decision}>{t.decisions[decision]}</option>)}
        </NativeSelect>
      </label>
      {check.decidedAt !== null && <p className="text-caption text-text-secondary">
        {t.decidedAt(new Date(check.decidedAt).toLocaleString(intlLocale[locale]))}
      </p>}
      <label className="grid gap-1 text-label">{t.note}
        <textarea className={textareaClass} maxLength={BRAND_LIMITS.note} value={draft.decisionNote}
          onChange={(event) => update({ decisionNote: event.target.value })} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={saving}>{saving ? t.saving : t.save}</Button>
        {dirty && <Button variant="ghost" onClick={() => { setDraft(toReview(check)); setMessage(undefined); onDirty(false) }}>{studio.discard}</Button>}
        <span aria-live="polite">
          {message && <span role={message === 'saved' ? 'status' : 'alert'}
            className={cn('text-sm', message === 'saved' ? 'text-success' : 'text-danger')}>{t[message]}</span>}
        </span>
      </div>
    </fieldset>
  </form>
}

/** Brand research of the local profile (YIN-5). It takes no workspace, so it also works before the first one exists. */
export function BrandPanel({ onOpenAgent }: { onOpenAgent: () => void }) {
  const { locale, m } = useI18n()
  const t = m.brand
  const describe = useChoiceLabel()
  const cliStatus = useCliStatus()
  const [history, setHistory] = useState<BrandCheck[]>()
  const [defaults, setDefaults] = useState<AiDefaults>()
  const [attempt, setAttempt] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [running, setRunning] = useState(false)
  /** The last run, also after its end. `turn` is set only while its answer is awaited. */
  const [runId, setRunId] = useState<string>()
  const [status, setStatus] = useState<Exclude<BrandResearchResult['status'], 'completed'> | 'error'>()
  const [savedAside, setSavedAside] = useState('')
  const [linkError, setLinkError] = useState(false)
  const turn = useRef<string | undefined>(undefined)
  const [dirty, setDirty] = useState(false)
  /** The same value for a search that ends later than the render that started it. */
  const latestDirty = useRef(false)
  useEffect(() => {
    let active = true
    void Promise.all([window.socialith.listBrandChecks(), window.socialith.readAiDefaults()]).then(([items, saved]) => {
      if (active) { setHistory(items); setDefaults(saved); setSelectedId(items[0]?.id ?? ''); setStatus(undefined) }
    }).catch(() => { if (active) setStatus('error') })
    return () => {
      active = false
      if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {})
      turn.current = undefined
    }
  }, [attempt])
  useKeepPage(running || dirty)
  usePageShown(() => { void window.socialith.readAiDefaults().then(setDefaults).catch(() => {}) })

  function markDirty(value: boolean): void {
    latestDirty.current = value
    setDirty(value)
  }

  function select(id: string): void {
    markDirty(false)
    setSelectedId(id)
    setSavedAside('')
    setLinkError(false)
  }

  const ready = Boolean(history && name.trim() && description.trim())
  async function search(event: FormEvent) {
    event.preventDefault()
    if (turn.current || !ready) return
    const id = crypto.randomUUID()
    turn.current = id
    setRunId(id)
    setRunning(true)
    setStatus(undefined)
    setSavedAside('')
    try {
      const result = await window.socialith.researchBrand(id, { name: name.trim(), description: description.trim() }, locale)
      if (turn.current !== id) return
      if (result.status === 'completed') {
        setHistory((items) => [result.check, ...(items ?? [])])
        // A search takes minutes, and the operator may be recording lookups meanwhile: opening the new check would drop them.
        if (latestDirty.current) setSavedAside(result.check.name)
        else select(result.check.id)
      } else setStatus(result.status)
    } catch { if (turn.current === id) setStatus('error') }
    finally { if (turn.current === id) { turn.current = undefined; setRunning(false) } }
  }

  const selected = history?.find((item) => item.id === selectedId)
  const outcomes: Partial<Record<string, string>> = t.outcomes
  // Like the competitor search: a run always uses the Research choice read with the page.
  const choice = defaults && sectionChoice(defaults, 'research')
  const onOpened = (ok: boolean) => setLinkError(!ok)
  return <Card className="grid min-w-0 grid-cols-1 gap-4">
    <div className="grid gap-1">
      <h2 className="text-section-title">{t.heading}</h2>
      <p className="text-sm text-text-secondary">{t.hint}</p>
      <p className="text-sm">{t.disclaimer}</p>
    </div>
    <form className="grid gap-3" onSubmit={(event) => void search(event)}>
      <label className="grid gap-1 text-label">{t.name}
        <Input required maxLength={BRAND_LIMITS.name} value={name} disabled={running} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="grid gap-1 text-label">{t.description}
        <textarea className={textareaClass} required maxLength={BRAND_LIMITS.description} value={description} disabled={running}
          onChange={(event) => setDescription(event.target.value)} />
      </label>
      <Button type="submit" className="justify-self-start" disabled={running || !ready} loading={running}>{running ? m.competitors.searching : t.search}</Button>
    </form>
    {defaults && <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="min-w-0 text-sm break-words text-text-secondary">
        {m.strategy.ai.model}: <span className="text-text">{describe(choice ?? null)}</span>
      </p>
      <Button variant="ghost" className="min-h-8 px-2" disabled={running} onClick={onOpenAgent}>{m.competitors.changeModel}</Button>
    </div>}
    <RunProgress runId={runId} />
    {status && status !== 'cancelled' && <p role="status" className="text-sm">
      {status === 'invalid_result' ? t.outcomes[status] : outcomes[status] ?? cliStatus(status, choice?.provider === 'claude' ? 'claude' : 'codex')}
    </p>}
    {savedAside && <p role="status" className="min-w-0 text-sm break-words">{t.savedAside(savedAside)}</p>}
    {(status === 'not_configured' || status === 'authentication_required' || status === 'unavailable') &&
      <Button variant="secondary" className="justify-self-start" onClick={onOpenAgent}>{m.competitors.setup}</Button>}
    {!history && (status === 'error'
      ? <Button variant="secondary" className="justify-self-start" onClick={() => { setStatus(undefined); setAttempt((value) => value + 1) }}>{m.research.retry}</Button>
      : <Skeleton label={t.loading} />)}
    {history?.length === 0 && <p className="text-sm text-text-secondary">{t.empty}</p>}
    {selected && <>
      <label className="grid min-w-0 gap-1 border-t pt-4 text-label">{t.history}
        <NativeSelect className="w-full" value={selected.id} disabled={dirty} aria-describedby={dirty ? 'brand-unsaved' : undefined} onChange={(event) => select(event.target.value)}>
          {history?.map((item) => <option value={item.id} key={item.id}>
            {item.name} · {new Date(item.createdAt).toLocaleString(intlLocale[locale])} · {t.decisions[item.decision]}
          </option>)}
        </NativeSelect>
      </label>
      {dirty && <p id="brand-unsaved" className="text-sm text-text-secondary">{t.unsaved}</p>}
      <p className="min-w-0 text-sm break-words text-text-secondary">{t.description}: <span className="text-text">{selected.description}</span></p>
      {selected.competitors.length
        ? <ComparisonTable rows={selected.competitors} caption={t.competitors(selected.competitors.length)} onOpened={onOpened} />
        : <p className="text-sm">{t.noCompetitors}</p>}
      {selected.similarNames.length
        ? <SimilarNamesTable rows={selected.similarNames} onOpened={onOpened} />
        : <p className="text-sm">{t.noSimilarNames}</p>}
      {linkError && <p role="alert" className="text-sm text-danger">{t.linkError}</p>}
      <ReviewForm key={selected.id} check={selected} dirty={dirty} onDirty={markDirty} onOpened={onOpened}
        onSaved={(saved) => {
          markDirty(false)
          setSavedAside('')
          setHistory((items) => items?.map((item) => item.id === saved.id ? saved : item))
        }} />
    </>}
  </Card>
}
