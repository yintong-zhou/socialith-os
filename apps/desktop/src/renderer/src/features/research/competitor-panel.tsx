import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useKeepPage, usePageShown } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { RunProgress } from '@/features/activity/run-progress'
import { useChoiceLabel, useCliStatus } from '@/features/agent/model-select'
import { useI18n } from '@/i18n'
import { sectionChoice, type AiDefaults } from '../../../../shared/ai-defaults'
import type { BrandCompetitor } from '../../../../shared/brand'
import type { Comparison, ComparisonResult, Competitor } from '../../../../shared/competitors'

/** The link to a source, and whether the search itself recorded it. */
export function SourceLink({ row, onOpened }: { row: Pick<Competitor, 'sourceUrl' | 'sourceInSearchTrace'>; onOpened: (ok: boolean) => void }) {
  const { m: { competitors: labels } } = useI18n()
  return <>
    <button type="button" className="mt-1 block break-all text-left text-primary underline" data-tooltip={row.sourceUrl} aria-description={row.sourceUrl}
      onClick={() => void window.socialith.openExternal(row.sourceUrl).then(() => onOpened(true), () => onOpened(false))}>
      {new URL(row.sourceUrl).hostname}
    </button><span className="text-caption text-text-secondary">
      {row.sourceInSearchTrace ? labels.tracedSource : labels.suggestedSource}
    </span>
  </>
}

/** Rows of a brand check also carry the kind of product. */
export function ComparisonTable({ rows, caption, onOpened }: {
  rows: (Competitor & Partial<Pick<BrandCompetitor, 'kind'>>)[]; caption: string; onOpened: (ok: boolean) => void
}) {
  const { m: { brand, competitors: labels } } = useI18n()
  return <div>
    <table className="record-table w-full text-left text-sm">
      <caption className="pb-3 text-left font-semibold">{caption}</caption>
      <thead><tr>{[labels.competitor, labels.audience, labels.offer, labels.evidence].map((title) =>
        <th key={title} scope="col" className="border-b p-2 text-label">{title}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) =>
        <tr key={index} className="border-b align-top">
          <th scope="row" className="p-2"><span className="block">{row.name}</span>
            <span className="font-normal text-text-secondary">{labels[row.relevance]}{row.kind && ` · ${brand.kinds[row.kind]}`}</span></th>
          <td data-label={labels.audience} className="p-2">{row.audience}</td><td data-label={labels.offer} className="p-2">{row.offer}</td>
          <td data-label={labels.evidence} className="p-2">{row.evidence}<SourceLink row={row} onOpened={onOpened} /></td>
        </tr>)}</tbody>
    </table>
  </div>
}

export function CompetitorPanel({ workspaceId, onOpenAgent }: { workspaceId: string; onOpenAgent: () => void }) {
  const { locale, m } = useI18n()
  const labels = m.competitors
  const describe = useChoiceLabel()
  const cliStatus = useCliStatus()
  const [history, setHistory] = useState<Comparison[]>()
  const [defaults, setDefaults] = useState<AiDefaults>()
  const [attempt, setAttempt] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [niche, setNiche] = useState('')
  const [running, setRunning] = useState(false)
  /** The last run, also after its end. `turn` is set only while its answer is awaited. */
  const [runId, setRunId] = useState<string>()
  const [status, setStatus] = useState<Exclude<ComparisonResult['status'], 'completed'> | 'error'>()
  const turn = useRef<string | undefined>(undefined)
  useEffect(() => {
    let active = true
    void Promise.all([window.socialith.listComparisons(workspaceId), window.socialith.readAiDefaults()]).then(([items, saved]) => {
      if (active) { setHistory(items); setDefaults(saved); setSelectedId(items[0]?.id ?? ''); setStatus(undefined) }
    }).catch(() => { if (active) setStatus('error') })
    return () => {
      active = false
      if (turn.current) void window.socialith.cancelAgentTurn(turn.current).catch(() => {})
      turn.current = undefined
    }
  }, [workspaceId, attempt])
  useKeepPage(running)
  usePageShown(() => { void window.socialith.readAiDefaults().then(setDefaults).catch(() => {}) })

  async function search(event: FormEvent) {
    event.preventDefault()
    if (turn.current || !niche.trim() || !history) return
    const id = crypto.randomUUID()
    turn.current = id
    setRunId(id)
    setRunning(true)
    setStatus(undefined)
    try {
      const result = await window.socialith.researchCompetitors(id, workspaceId, niche.trim(), locale)
      if (turn.current !== id) return
      if (result.status === 'completed') {
        setHistory((items) => [result.comparison, ...(items ?? [])])
        setSelectedId(result.comparison.id)
      } else setStatus(result.status)
    } catch { if (turn.current === id) setStatus('error') }
    finally { if (turn.current === id) { turn.current = undefined; setRunning(false) } }
  }

  const selected = history?.find((item) => item.id === selectedId)
  const outcomes: Partial<Record<string, string>> = labels.outcomes
  // The panel has no picker of its own: a run always uses the choice read with the page.
  const provider = defaults && sectionChoice(defaults, 'research')?.provider === 'claude' ? 'claude' : 'codex'
  return <Card className="grid min-w-0 grid-cols-1 gap-4">
    <div className="grid gap-1"><h2 className="text-section-title">{labels.heading}</h2><p className="text-sm text-text-secondary">{labels.hint}</p></div>
    <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void search(event)}>
      <label className="grid min-w-0 flex-1 basis-44 gap-1 text-label">{labels.niche}
        <Input required maxLength={200} value={niche} disabled={running} onChange={(event) => setNiche(event.target.value)} />
      </label>
      <Button type="submit" disabled={!history || running || !niche.trim()} loading={running}>
        {running ? labels.searching : labels.search}
      </Button>
    </form>
    {defaults && <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="min-w-0 text-sm break-words text-text-secondary">
        {m.strategy.ai.model}: <span className="text-text">{describe(sectionChoice(defaults, 'research'))}</span>
      </p>
      <Button variant="ghost" className="min-h-8 px-2" disabled={running} onClick={onOpenAgent}>{labels.changeModel}</Button>
    </div>}
    <RunProgress runId={runId} />
    {status && status !== 'cancelled' && <p role="status" className="text-sm">{status === 'no_results' || status === 'invalid_result' ? outcomes[status] : outcomes[status] ?? cliStatus(status, provider)}</p>}
    {(status === 'not_configured' || status === 'authentication_required' || status === 'unavailable') &&
      <Button variant="secondary" className="justify-self-start" onClick={onOpenAgent}>{labels.setup}</Button>}
    {!history && status === 'error' &&
      <Button variant="secondary" onClick={() => setAttempt((value) => value + 1)}>{m.research.retry}</Button>}
    {selected && <>
      <label className="grid gap-1 text-label">{labels.history}
        <NativeSelect value={selected.id} onChange={(event) => setSelectedId(event.target.value)}>
          {history?.map((item) => <option value={item.id} key={item.id}>
            {item.niche} · {new Date(item.createdAt).toLocaleString(locale)}
          </option>)}
        </NativeSelect>
      </label>
      <ComparisonTable rows={selected.competitors} caption={labels.candidates(selected.competitors.length)} onOpened={(ok) => { if (!ok) setStatus('error') }} />
    </>}
  </Card>
}
