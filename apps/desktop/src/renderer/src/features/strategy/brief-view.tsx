import type { ReactNode } from 'react'
import { InfoNote } from '@/components/ui/info-note'
import { useI18n } from '@/i18n'
import type { NicheBriefFields } from '../../../../shared/niche'

/** The meaning of a term of the strategy with an example. Goes beside its label. */
export function TermNote({ term }: { term: keyof NicheBriefFields | 'comparison' }) {
  const { m } = useI18n()
  return <InfoNote about={m.strategy.editor[term]}><p>{m.notes.strategy.terms[term]}</p></InfoNote>
}

/** A strategy to read, not to fill in: an AI proposal or the saved one. */
export function BriefView({ brief }: { brief: NicheBriefFields }) {
  const { m } = useI18n()
  const part = (term: keyof NicheBriefFields, content: ReactNode) => (
    <div className="grid min-w-0 content-start gap-1">
      <div className="flex items-center gap-1"><h3 className="text-label text-text-secondary">{m.strategy.editor[term]}</h3><TermNote term={term} /></div>
      {content}
    </div>
  )
  const text = (value: string) => <p className="break-words whitespace-pre-wrap">{value}</p>
  return (
    <div className="grid gap-5">
      {part('niche', <p className="text-card-title break-words">{brief.niche}</p>)}
      <div className="grid gap-5 @3xl:grid-cols-3">
        {part('audience', text(brief.audience))}
        {part('positioning', text(brief.positioning))}
        {part('voice', text(brief.voice))}
      </div>
      {part('pillars', <ul className="flex flex-wrap gap-2">{brief.pillars.map((pillar, index) => (
        <li key={index} className="min-w-0 rounded-input border bg-surface-raised px-2 py-1 text-sm break-words">{pillar}</li>
      ))}</ul>)}
      {part('formats', <ul className="grid gap-3 @lg:grid-cols-2 @3xl:grid-cols-3">{brief.formats.map((format, index) => (
        <li key={index} className="min-w-0 rounded-input border p-3 text-sm break-words">
          <p className="font-medium">{format.name}</p>
          <p className="text-caption text-text-secondary">{format.cadence}</p>
          <p className="mt-1 text-text-secondary">{format.description}</p>
        </li>
      ))}</ul>)}
    </div>
  )
}
