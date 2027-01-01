import { useMemo } from 'react'
import { StatusBadge, type Status } from '@/components/ui/badge'
import { InfoNote } from '@/components/ui/info-note'
import { intlLocale, useI18n } from '@/i18n'
import type { Messages } from '@/i18n/en'
import { MAX_SCRIPT_LENGTH } from '../../../../shared/studio'
import { checkWriting, type WritingChecks as Result } from '../../../../shared/writing-checks'

const verdictStatus: Record<Result['verdict'], Status> = { ready: 'approved', review: 'inReview', fix: 'failed' }

function detail(check: Result['checks'][number], t: Messages['studio']['writingChecks'], format: (value: number) => string): string {
  if ('tooShort' in check && check.tooShort) return t.tooShort
  switch (check.id) {
    case 'sentenceVariety': return t.sentenceVariety(format(check.variation ?? 0), check.sentences)
    case 'specifics': return t.specifics(check.markers ?? 0, format(check.per100 ?? 0))
    case 'stockPhrases': return t.stockPhrases(check.hits, format(check.per100), check.found.slice(0, 4).join(', ') + (check.found.length > 4 ? ', …' : ''))
    case 'typography': return t.typography(check)
    case 'voice': return t.voice(format(check.contractions ?? 0), format(check.pronouns ?? 0), check.tells) + (check.uniformBullets ? ` ${t.uniformBullets}` : '')
  }
}

export function WritingChecks({ label, text }: { label: string; text: string }) {
  const { locale, m: { studio: { writingChecks: t }, notes } } = useI18n()
  const result = useMemo(() => text.trim() && text.length <= MAX_SCRIPT_LENGTH ? checkWriting({ text }) : null, [text])
  if (!result) return null
  const format = (value: number): string => value.toLocaleString(intlLocale[locale], { maximumFractionDigits: 2 })
  // Short texts score 50 on the checks they cannot measure, so a verdict would only ever say "review".
  const judged = result.checks.every((check) => !('tooShort' in check) || !check.tooShort)

  return (
    <section aria-label={`${t.title}: ${label}`} className="grid gap-2 rounded-input border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex items-center gap-1">
          <span className="text-label">{t.title}</span>
          <InfoNote about={`${t.title}: ${label}`}><p>{notes.create.writingChecks}</p></InfoNote>
        </div>
        {judged
          ? <span className="flex items-center gap-2">
            <span className="text-caption tabular-nums">{t.score(format(result.overall))}</span>
            <StatusBadge status={verdictStatus[result.verdict]} label={t.verdicts[result.verdict]} />
          </span>
          : <span className="text-caption text-text-muted">{t.noVerdict}</span>}
      </div>
      <ul className="grid gap-1 text-caption">
        {result.checks.map((check) => (
          <li key={check.id} className="grid grid-cols-[minmax(0,1fr)_2.5rem] gap-x-2 @md:grid-cols-[8rem_2.5rem_minmax(0,1fr)]">
            <span>{t.names[check.id]}</span>
            {/* A check that could not measure has no score, even though the heuristic counts it as 50. */}
            <span className="text-right tabular-nums">{'tooShort' in check && check.tooShort ? '—' : format(check.score)}</span>
            <span className="text-text-muted @max-md:col-span-full">{detail(check, t, format)}</span>
          </li>
        ))}
      </ul>
      {judged && result.weakest && <p className="text-caption text-warning">{t.weakest(t.names[result.weakest])}</p>}
      <p className="text-caption text-text-muted">{t.note}</p>
    </section>
  )
}
