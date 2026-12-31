import { CircleAlert, CircleX } from 'lucide-react'
import { useMemo } from 'react'
import { StatusBadge, type Status } from '@/components/ui/badge'
import { InfoNote } from '@/components/ui/info-note'
import { intlLocale, useI18n } from '@/i18n'
import type { Messages } from '@/i18n/en'
import { CAPTION_HASHTAG_LIMIT, CAPTION_VISIBLE_CHARACTERS, lintCaption, type CaptionFinding, type CaptionLint } from '../../../../shared/caption-lint'
import { MAX_CAPTION_LENGTH } from '../../../../shared/studio'

const verdictStatus: Record<CaptionLint['verdict'], Status> = { ready: 'approved', review: 'inReview', fix: 'failed' }

function message(finding: CaptionFinding, t: Messages['studio']['captionChecks'], format: (value: number) => string): string {
  switch (finding.check) {
    case 'length': return t.length(finding.characters, finding.limit)
    case 'firstLine': return finding.reason === 'blank' ? t.blank : finding.reason === 'opensOnTag' ? t.opensOnTag : t.cut(finding.characters, CAPTION_VISIBLE_CHARACTERS)
    case 'concreteHook': return t.notConcrete
    case 'hashtags': return finding.reason === 'overLimit' ? t.overLimit(finding.tags.length, CAPTION_HASHTAG_LIMIT) : t.generic(finding.generic.join(' '))
    case 'tagPlacement': return t.tagVisible
    case 'links': return t.links(finding.count)
    case 'oneAsk': return finding.asks.length === 0 ? t.noAsk : t.manyAsks(finding.asks.map((ask) => t.asks[ask]).join(', '))
    case 'emoji': return t.emoji(format(finding.per100))
    case 'searchTerms': return t.searchTerms(finding.missing.join(', '))
  }
}

export function CaptionChecks({ caption }: { caption: string }) {
  const { locale, m: { studio: { captionChecks: t }, notes } } = useI18n()
  const result = useMemo(() => caption.trim() && caption.length <= MAX_CAPTION_LENGTH ? lintCaption({ caption }) : null, [caption])
  if (!result) return null
  const format = (value: number): string => value.toLocaleString(intlLocale[locale], { maximumFractionDigits: 1 })
  const issues = result.findings.filter(({ status }) => status !== 'pass')

  return (
    <section aria-label={t.title} className="grid grid-cols-1 gap-2 rounded-input border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex items-center gap-1">
          <span className="text-label">{t.title}</span>
          <InfoNote about={t.title}><p>{notes.create.captionChecks}</p></InfoNote>
        </div>
        <StatusBadge status={verdictStatus[result.verdict]} label={t.verdicts[result.verdict]} />
      </div>
      {issues.length > 0 && (
        <ul className="grid gap-1 text-caption">
          {issues.map((finding) => {
            const Icon = finding.status === 'fail' ? CircleX : CircleAlert
            return (
              <li key={finding.check} className={finding.status === 'fail' ? 'flex gap-1.5 text-danger' : 'flex gap-1.5 text-warning'}>
                <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                {message(finding, t, format)}
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-caption text-text-muted">{t.note}</p>
    </section>
  )
}
