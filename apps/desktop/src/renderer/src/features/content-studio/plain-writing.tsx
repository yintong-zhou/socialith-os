import { CircleAlert } from 'lucide-react'
import { useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { InfoNote } from '@/components/ui/info-note'
import { intlLocale, useI18n } from '@/i18n'
import { humanize } from '../../../../shared/humanize'
import { MAX_SCRIPT_LENGTH } from '../../../../shared/studio'

type PlainWritingProps = {
  label: string
  text: string
  max: number
  /** Omitted when the draft cannot be edited. Applying only fills the field; saving a revision is still the write. */
  onApply?: (text: string) => void
  /** Shows nothing while there is nothing to change, for forms with many short fields. */
  quiet?: boolean
}

export function PlainWriting({ label, text, max, onApply, quiet = false }: PlainWritingProps) {
  const { locale, m: { studio: { plainWriting: t } } } = useI18n()
  const result = useMemo(() => text.trim() && text.length <= MAX_SCRIPT_LENGTH ? humanize({ text }) : null, [text])
  if (!result) return null
  const changed = result.text !== text.trim()
  if (quiet && !changed && !result.structures.length) return null
  const fits = result.text.length <= max
  const times = (count: number): string => count > 1 ? ` ×${count}` : ''
  const changes = [
    ...result.invisible.map(({ codePoint, name, action, count }) => {
      const from = codePoint && name ? `${codePoint} ${name}` : t.otherInvisible
      return (action === 'space' ? t.spaced(from) : t.removed(from)) + times(count)
    }),
    ...result.typographic.map(({ char, replacement, count }) => t.replaced(char, replacement) + times(count)),
    ...result.lexical.map(({ find, replace, count }) => (replace ? t.replaced(`“${find}”`, `“${replace}”`) : t.removed(`“${find}”`)) + times(count))
  ]
  const total = [...result.invisible, ...result.typographic, ...result.lexical].reduce((sum, { count }) => sum + count, 0)

  return (
    <section aria-label={`${t.title}: ${label}`} className="grid gap-2 rounded-input border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex items-center gap-1">
          <span className="text-label">{t.title}</span>
          {/* The quiet ones repeat in every scene, where a run disables the fieldset and its buttons. */}
          {!quiet && <InfoNote about={`${t.title}: ${label}`}><p>{t.note}</p></InfoNote>}
        </div>
        <span className="text-caption tabular-nums">{changed || result.structures.length ? t.summary(total, result.structures.length) : t.clean}</span>
      </div>
      {changes.length > 0 && <ul className="grid gap-1 text-caption text-text-muted">{changes.map((change) => <li key={change}>{change}</li>)}</ul>}
      {changed && (
        <div className="grid gap-2">
          <span className="text-caption text-text-muted">{t.suggestion}</span>
          <p className="max-h-48 overflow-y-auto overscroll-contain whitespace-pre-wrap rounded-input border border-border p-2 text-caption">{result.text}</p>
          {onApply && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" disabled={!fits} onClick={() => onApply(result.text)}>{t.apply}</Button>
              {!fits && <span className="text-caption text-warning">{t.tooLong(max)}</span>}
            </div>
          )}
        </div>
      )}
      {result.structures.length > 0 && (
        <ul className="grid gap-1 text-caption">
          {result.structures.map((structure) => (
            <li key={structure.id} className="flex gap-1.5 text-warning">
              <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              {structure.id === 'uniformSentences'
                ? t.uniformSentences(structure.variation.toLocaleString(intlLocale[locale], { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
                : t.structures[structure.id] + times(structure.count)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
