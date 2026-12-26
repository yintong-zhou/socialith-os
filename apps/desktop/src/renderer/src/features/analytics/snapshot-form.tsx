import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { DateTimeInput } from '@/components/ui/date-time-input'
import { controlClass, Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { wallTime, wallTimeFormatter } from '../../../../shared/editorial'
import {
  defaultQuality, METRICS, MISSING_REASONS, snapshotRange,
  type Metric, type MetricValue, type MetricValues, type MissingReason, type Publication, type SnapshotInput, type SnapshotWindow
} from '../../../../shared/publications'

type Field = { value: string; quality: 'actual' | 'estimated'; reason: MissingReason | '' }

function initialFields({ format, snapshots }: Publication, window: SnapshotWindow): Record<Metric, Field> {
  const saved = snapshots[window][0]?.metrics
  return Object.fromEntries(METRICS.map((metric): [Metric, Field] => {
    const item = saved?.[metric]
    const quality = defaultQuality(metric)
    if (item && item.quality !== 'missing') return [metric, { value: String(item.value), quality: item.quality, reason: '' }]
    const reason = item && item.reason !== 'snapshotMissed' ? item.reason : metric === 'follows' && format === 'reel' ? 'notOffered' : ''
    return [metric, { value: '', quality, reason }]
  })) as Record<Metric, Field>
}

const toValue = ({ value, quality, reason }: Field): MetricValue =>
  value.trim() === '' ? { quality: 'missing', reason: reason as MissingReason } : { quality, value: Number(value) }

/** One reading of a post. An empty value needs a reason, and it is saved as missing, never as zero. */
export function SnapshotForm({ publication, window, now, busy, onSubmit, onCancel }: {
  publication: Publication; window: SnapshotWindow; now: number; busy: boolean
  onSubmit: (input: SnapshotInput) => void; onCancel: () => void
}) {
  const { locale, m } = useI18n()
  const t = m.publications
  const { timeZone } = publication
  const saved = publication.snapshots[window][0]
  const { from, to } = snapshotRange(window, publication.publishedAt)
  const byZone = wallTimeFormatter(timeZone)
  const date = new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'medium', timeStyle: 'short', timeZone })
  const [missed, setMissed] = useState(saved ? saved.readAt === null : false)
  const [readAt, setReadAt] = useState(() => {
    const at = saved?.readAt ?? (now >= from && now <= to ? now : null)
    return at === null ? '' : wallTime(byZone, at).slice(0, 16)
  })
  const [fields, setFields] = useState(() => initialFields(publication, window))
  const [note, setNote] = useState(saved?.note ?? '')
  const update = (metric: Metric, change: Partial<Field>) => setFields((current) => ({ ...current, [metric]: { ...current[metric], ...change } }))
  const needsNote = !missed && METRICS.some((metric) => fields[metric].value.trim() === '' && fields[metric].reason === 'other')

  function submit(): void {
    const metrics = Object.fromEntries(METRICS.map((metric) =>
      [metric, missed ? { quality: 'missing', reason: 'snapshotMissed' } : toValue(fields[metric])])) as MetricValues
    onSubmit({ publicationId: publication.id, window, readAt: missed ? null : { local: readAt, timeZone }, metrics, note })
  }

  return (
    <form className="grid grid-cols-1 gap-4 rounded-input border p-4" aria-label={t.snapshotForm(t.windows[window])}
      onSubmit={(event) => { event.preventDefault(); submit() }}>
      <div>
        <h3 className="text-label">{t.snapshotForm(t.windows[window])}</h3>
        <p className="text-caption text-text-secondary">{t.windowRange(date.format(from), date.format(to), timeZone)}</p>
        {saved && <p className="text-caption text-text-secondary">{t.correctionHint}</p>}
      </div>
      {now > to && (
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-primary" checked={missed} disabled={busy} onChange={(event) => setMissed(event.target.checked)} />
          {t.missed}
        </label>
      )}
      {missed ? <p className="text-text-secondary">{t.missedHint}</p> : <>
        <div className="grid max-w-64 grid-cols-1 gap-1 text-label">
          <label htmlFor={`${publication.id}-read-at`}>{t.readAt}</label>
          <DateTimeInput id={`${publication.id}-read-at`} required value={readAt} disabled={busy} onValueChange={setReadAt} />
        </div>
        <fieldset className="grid min-w-0 grid-cols-1 gap-2">
          <legend className="mb-2 text-caption text-text-secondary">{t.valuesHint}</legend>
          {METRICS.map((metric) => {
            const field = fields[metric]
            const empty = field.value.trim() === ''
            return (
              <div key={metric} className="grid items-center gap-2 @lg:grid-cols-[8rem_minmax(0,10rem)_minmax(0,16rem)]">
                <label htmlFor={`${publication.id}-${metric}`} className="text-label">{t.metrics[metric]}</label>
                <Input id={`${publication.id}-${metric}`} type="number" min={0} step={1} max={Number.MAX_SAFE_INTEGER} inputMode="numeric"
                  className="text-right tabular-nums" value={field.value} disabled={busy} onChange={(event) => update(metric, { value: event.target.value })} />
                {empty ? (
                  <NativeSelect aria-label={t.reasonFor(t.metrics[metric])} required value={field.reason} disabled={busy}
                    onChange={(event) => update(metric, { reason: event.target.value as MissingReason | '' })}>
                    <option value="">{t.chooseReason}</option>
                    {MISSING_REASONS.filter((reason) => reason !== 'snapshotMissed').map((reason) => <option key={reason} value={reason}>{t.reasons[reason]}</option>)}
                  </NativeSelect>
                ) : (
                  <NativeSelect aria-label={t.qualityFor(t.metrics[metric])} value={field.quality} disabled={busy}
                    onChange={(event) => update(metric, { quality: event.target.value === 'actual' ? 'actual' : 'estimated' })}>
                    <option value="actual">{t.qualities.actual}</option>
                    <option value="estimated">{t.qualities.estimated}</option>
                  </NativeSelect>
                )}
              </div>
            )
          })}
        </fieldset>
      </>}
      <label className="grid gap-1 text-label">
        {needsNote ? t.noteRequired : t.note}
        <textarea className={cn(controlClass, 'h-auto min-h-16 resize-y px-3 py-2')} maxLength={1000} required={needsNote} value={note} disabled={busy}
          onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy} loading={busy}>{busy ? m.studio.saving : t.save}</Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>{t.cancel}</Button>
      </div>
    </form>
  )
}
