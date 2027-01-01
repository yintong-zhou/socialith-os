import { useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { useKeepPage } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { controlClass } from '@/components/ui/input'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { MAX_ADDED_REELS, readPastedReels, REEL_FIELDS, type CollectedReel, type PastedReel, type ReelInput } from '../../../../shared/reels'
import { remainingPaste } from './reel-rules'

function PastedRow({ row }: { row: PastedReel }) {
  const { locale, m: { reels: t } } = useI18n()
  const number = (value: number) => value.toLocaleString(intlLocale[locale])
  const reel = row.kind === 'ready' ? row.reel : undefined
  return <li className="grid min-w-0 gap-0.5 py-2 text-sm">
    <p className="wrap-anywhere"><span className="text-text-secondary">{t.line(row.line)}</span> · {row.kind === 'unreadable'
      ? row.text.split('\t').join(' · ') : `@${row.reel.account} · ${row.reel.hook}`}</p>
    {/* What was read from the cells, so that the operator can compare it with the spreadsheet. */}
    {reel && <p className="text-caption wrap-anywhere text-text-secondary">
      {[
        `${t.fields.views}: ${number(reel.views)}`, reel.usualViews === null ? t.noUsual : t.usual(number(reel.usualViews)),
        reel.followers === null ? t.noFollowers : t.followers(number(reel.followers)), reel.publishedOn, reel.permalink
      ].filter(Boolean).join(' · ')}
    </p>}
    {row.kind === 'unreadable' && <ul className="text-caption text-danger">
      {row.problems.length === 0 ? <li>{t.noColumns}</li> : row.problems.map((field) => <li key={field}>{t.fields[field]}: {t.problems[field]}</li>)}
    </ul>}
  </li>
}

/** Rows copied from a spreadsheet, read while the operator types. Only the ready ones are saved: the unreadable ones stay in the box. */
export function ReelPaste({ reels, onAdd }: {
  reels: CollectedReel[]
  /** Resolves to how many were added. */
  onAdd: (reels: ReelInput[]) => Promise<number>
}) {
  const { m } = useI18n()
  const t = m.reels
  const id = useId()
  const box = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<number | 'error'>()
  useKeepPage(saving || Boolean(text.trim()))
  const pasted = useMemo(() => readPastedReels(text, reels), [text, reels])
  const { rows, incomplete, ignored } = pasted
  const groups = (['unreadable', 'ready', 'duplicate'] as const).map((kind) => ({ kind, rows: rows.filter((row) => row.kind === kind) }))
  const ready = rows.flatMap((row) => row.kind === 'ready' ? [row.reel] : [])
  const tooMany = ready.length > MAX_ADDED_REELS

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (saving || !ready.length || tooMany) return
    setSaving(true)
    setResult(undefined)
    try {
      setResult(await onAdd(ready))
      setText(remainingPaste(pasted))
      // The button is disabled now, and the lines to correct are here.
      box.current?.focus()
    } catch { setResult('error') }
    finally { setSaving(false) }
  }

  return (
    <form className="grid grid-cols-1 gap-3" aria-label={t.paste} onSubmit={(event) => void save(event)}>
      <div id={`${id}-hint`} className="grid gap-1 text-sm text-text-secondary">
        <p>{t.pasteOrder(REEL_FIELDS.map((field) => t.fields[field]).join(', '))}</p>
        <p>{t.pasteHeader}</p>
      </div>
      <label className="grid min-w-0 gap-1 text-label">{t.pasted}
        {/* One line on screen for each row, so that the line numbers below can be counted. */}
        <textarea ref={box} className={cn(controlClass, 'h-auto min-h-32 resize-y overflow-x-auto px-3 py-2 whitespace-pre')} aria-describedby={`${id}-hint`} spellCheck={false}
          value={text} readOnly={saving} onChange={(event) => { setText(event.target.value); setResult(undefined) }} />
      </label>
      {typeof result === 'number' && <p role="status" className="text-sm text-success">{t.added(result)}</p>}
      {typeof result === 'number' && text && <p className="text-sm">{t.linesLeft}</p>}
      {result === 'error' && <p role="alert" className="text-sm text-danger">{t.saveFailed}</p>}
      {incomplete && <p role="alert" className="text-sm text-danger">{t.missingColumns(incomplete.line, incomplete.missing.map((field) => t.fields[field]).join(', '))}</p>}
      {rows.length > 0 && <>
        {ignored.length > 0 && <p className="text-sm wrap-anywhere">{t.ignoredColumns(ignored.join(', '))}</p>}
        {typeof result !== 'number' && <p role="status" className="text-sm">{t.read(ready.length, rows.length)}</p>}
        {groups.filter((group) => group.rows.length > 0).map((group) => <div key={group.kind} className="grid min-w-0 grid-cols-1 gap-1">
          <h3 className="text-label">{t.groups[group.kind]} ({group.rows.length})</h3>
          <ul className="max-h-64 divide-y overflow-y-auto overscroll-contain rounded-input border px-3">
            {group.rows.map((row) => <PastedRow key={row.line} row={row} />)}
          </ul>
        </div>)}
      </>}
      {tooMany && <p id={`${id}-limit`} role="alert" className="text-sm text-danger">{t.tooMany(ready.length, MAX_ADDED_REELS)}</p>}
      <Button type="submit" className="justify-self-start" disabled={!ready.length || tooMany} loading={saving} aria-describedby={tooMany ? `${id}-limit` : undefined}>
        {saving ? m.studio.saving : t.saveRows(ready.length)}
      </Button>
    </form>
  )
}
