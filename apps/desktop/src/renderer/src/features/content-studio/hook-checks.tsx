import { CircleAlert, CircleX } from 'lucide-react'
import { useMemo } from 'react'
import { StatusBadge, type Status } from '@/components/ui/badge'
import { InfoNote } from '@/components/ui/info-note'
import { intlLocale, useI18n } from '@/i18n'
import { MAX_HOOK_LENGTH, scoreHooks, type HookScore } from '../../../../shared/hook-score'

const verdictStatus: Record<HookScore['verdict'], Status> = { strong: 'approved', ok: 'inReview', weak: 'failed' }

export function HookChecks({ script }: { script: string }) {
  const { locale, m: { studio: { hookChecks: t }, notes } } = useI18n()
  const hook = script.split('\n').map((line) => line.trim()).find(Boolean) ?? ''
  const result = useMemo(() => hook && hook.length <= MAX_HOOK_LENGTH ? scoreHooks({ hooks: [hook] }).results[0] : undefined, [hook])
  if (!result) return null
  const format = (value: number): string => value.toLocaleString(intlLocale[locale], { maximumFractionDigits: 1 })
  const { checks, weakest } = result
  const weakestMessage = weakest === 'length' ? t.weakest.length(checks.length.words, format(checks.length.seconds))
    : weakest === 'frontload' ? t.weakest.frontload(checks.frontload.payload, checks.frontload.weakOpener)
      : t.weakest[weakest]

  return (
    <section aria-label={t.title} className="grid grid-cols-1 gap-2 rounded-input border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <span className="text-label">{t.title}</span>
          <InfoNote about={t.title}><p>{notes.create.hook}</p></InfoNote>
        </div>
        <span className="flex items-center gap-2">
          <span className="text-caption whitespace-nowrap tabular-nums">{t.score(format(result.score))}</span>
          <StatusBadge status={verdictStatus[result.verdict]} label={t.verdicts[result.verdict]} />
        </span>
      </div>
      {result.verdict !== 'strong' && <ul className="grid gap-1 text-caption">
        {result.flags.map((flag) => (
          <li key={flag} className="flex gap-1.5 text-danger">
            <CircleX aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            {t.flags[flag]}
          </li>
        ))}
        <li className="flex gap-1.5 text-warning">
          <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {weakestMessage}
        </li>
      </ul>}
      <p className="text-caption text-text-muted">{t.note}</p>
    </section>
  )
}
