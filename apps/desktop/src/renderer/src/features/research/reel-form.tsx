import { CircleAlert } from 'lucide-react'
import { useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useKeepPage } from '@/components/layout/kept-pages'
import { Button } from '@/components/ui/button'
import { InfoNote } from '@/components/ui/info-note'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { readReel, REEL_FIELDS, REQUIRED_REEL_FIELDS, type ReelField, type ReelInput } from '../../../../shared/reels'
import { reelCells } from './reel-rules'

/** The keys that open the Chromium picker, as in DateTimeInput. */
function keepClosed(event: KeyboardEvent): void {
  if (event.key === ' ' || event.key === 'F4' || (event.altKey && event.key === 'ArrowDown')) event.preventDefault()
}

/** One Reel as the operator read it. Without `reel` it adds a new one, and stays open for the next. */
export function ReelForm({ reel, focus, onSave, onCancel }: {
  reel?: ReelInput
  /** The field to start from, when the form takes the place of the button that opened it. */
  focus?: ReelField
  /** Resolves to false when the workspace already has this Reel. */
  onSave: (reel: ReelInput) => Promise<boolean>
  onCancel?: () => void
}) {
  const { m } = useI18n()
  const t = m.reels
  const id = useId()
  const start = reelCells(reel)
  const [cells, setCells] = useState(start)
  const [problems, setProblems] = useState<ReelField[]>([])
  const [state, setState] = useState<'saving' | 'added' | 'duplicate' | 'error'>()
  const saving = state === 'saving'
  useKeepPage(saving || REEL_FIELDS.some((field) => cells[field].trim() !== start[field]))

  function change(field: ReelField, value: string): void {
    setCells((current) => ({ ...current, [field]: value }))
    setProblems((current) => current.filter((item) => item !== field))
    setState(undefined)
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (saving) return
    const { elements } = event.currentTarget
    const input = (field: ReelField) => elements.namedItem(field) as HTMLInputElement
    // A date typed in part has an empty value, which would be saved as missing.
    const result = readReel(input('publishedOn').validity.badInput ? { ...cells, publishedOn: '?' } : cells)
    if ('problems' in result) {
      setProblems(result.problems)
      setState(undefined)
      input(result.problems[0]!).focus()
      return
    }
    setState('saving')
    try {
      if (!await onSave(result.reel)) return setState('duplicate')
      // The form of a saved Reel is gone by now.
      if (reel) return
      setCells(reelCells())
      setState('added')
      input('account').focus()
    } catch { setState('error') }
  }

  return (
    <form noValidate className="grid grid-cols-1 gap-4" aria-label={reel ? t.editReel(reel.hook) : t.addOne} onSubmit={(event) => void submit(event)}>
      <p className="text-caption text-text-secondary">{t.counts}</p>
      <div className="grid grid-cols-1 gap-3 @lg:grid-cols-3">
        {REEL_FIELDS.map((field) => {
          const invalid = problems.includes(field)
          const date = field === 'publishedOn'
          return <div key={field} className={cn('grid min-w-0 content-start gap-1', field === 'hook' && '@lg:col-span-full')}>
            <div className="flex min-h-6 items-center gap-1">
              <label htmlFor={id + field} className="text-label">
                {t.fields[field]}{!REQUIRED_REEL_FIELDS.includes(field) && <span className="font-normal text-text-secondary"> {t.optional}</span>}
              </label>
              {field === 'usualViews' && <InfoNote about={t.fields.usualViews}><p>{m.notes.research.usualViews}</p><p>{m.notes.research.noUsualViews}</p></InfoNote>}
            </div>
            {/* Read only while it saves: a disabled field would lose the focus. */}
            <Input id={id + field} name={field} type={date ? 'date' : 'text'} autoComplete="off" spellCheck={field === 'hook'} value={cells[field]}
              readOnly={saving} autoFocus={field === focus} aria-required={REQUIRED_REEL_FIELDS.includes(field)} placeholder={field === 'permalink' ? 'https://www.instagram.com/reel/…' : undefined}
              aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}${field}-problem` : undefined}
              onKeyDown={date ? keepClosed : undefined} onChange={(event) => change(field, event.target.value)} />
            {invalid && <p id={`${id}${field}-problem`} className="flex gap-1.5 text-caption text-danger">
              <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />{date ? t.dateIncomplete : t.problems[field]}
            </p>}
          </div>
        })}
      </div>
      {state === 'duplicate' && <p role="alert" className="text-sm text-danger">{t.duplicate}</p>}
      {state === 'error' && <p role="alert" className="text-sm text-danger">{t.saveFailed}</p>}
      {state === 'added' && <p role="status" className="text-sm text-success">{t.added(1)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={saving}>{saving ? m.studio.saving : t.save}</Button>
        {onCancel && <Button variant="ghost" disabled={saving} onClick={onCancel}>{m.research.cancel}</Button>}
      </div>
    </form>
  )
}
