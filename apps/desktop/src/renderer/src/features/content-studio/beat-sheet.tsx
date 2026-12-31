import { CircleAlert, CircleCheck } from 'lucide-react'
import { useMemo } from 'react'
import { InfoNote } from '@/components/ui/info-note'
import { intlLocale, useI18n } from '@/i18n'
import type { Messages } from '@/i18n/en'
import { beatSheetInput, buildBeatSheet, type BeatSheet as Sheet } from '../../../../shared/beat-sheet'

type Note = Sheet['notes'][number]

function message(note: Note, t: Messages['studio']['beatSheet'], format: (value: number) => string): string | null {
  switch (note.id) {
    case 'hookLong': return t.hookLong(format(note.seconds), note.maxWords)
    case 'hookAbstract': return t.hookAbstract
    case 'longBeats': return t.longBeats(note.beats.join(', '))
    case 'abstractRun': return t.abstractRun(note.from, note.to)
    case 'loop': return t.loop(note.words.join(', '))
    case 'noLoop': return t.noLoop
    default: return null // Target notes: the UI sets no target length.
  }
}

export function BeatSheet({ script }: { script: string }) {
  const { locale, m: { studio: { beatSheet: t }, notes } } = useI18n()
  const sheet = useMemo(() => beatSheetInput.safeParse({ script }).success ? buildBeatSheet({ script }) : null, [script])
  if (!sheet) return null
  const format = (value: number): string => value.toLocaleString(intlLocale[locale], { maximumFractionDigits: 1 })
  // Upstream's m:ss.s timecode.
  const timecode = (value: number): string => `${Math.floor(value / 60)}:${(value % 60).toLocaleString(intlLocale[locale],
    { minimumIntegerDigits: 2, minimumFractionDigits: 1, maximumFractionDigits: 1 })}`

  return (
    <section aria-label={t.title} className="grid grid-cols-1 gap-2 rounded-input border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex items-center gap-1">
          <span className="text-label">{t.title}</span>
          <InfoNote about={t.title}><p>{notes.create.beatSheet}</p></InfoNote>
        </div>
        <span className="text-caption tabular-nums">{t.summary(sheet.totalWords, format(sheet.totalSeconds), sheet.wpm)}</span>
      </div>
      <ol className="grid gap-1 text-caption">
        {sheet.beats.map((beat) => (
          <li key={beat.n} className="grid grid-cols-[3.5rem_3rem_minmax(0,1fr)] gap-x-2 @md:grid-cols-[3.5rem_3rem_4.5rem_minmax(0,1fr)]">
            <span className="tabular-nums text-text-muted">{timecode(beat.start)}</span>
            <span className={beat.flags.length ? 'tabular-nums text-warning' : 'tabular-nums'}>{t.seconds(format(beat.duration))}</span>
            <span className="text-text-muted">{beat.label ? t.labels[beat.label] : ''}</span>
            <span className="@max-md:col-span-full">
              {beat.text}
              {beat.flags.map((flag) => <span key={flag} className="ml-1.5 text-warning">({t.flags[flag]})</span>)}
            </span>
          </li>
        ))}
      </ol>
      <ul className="grid gap-1 text-caption">
        {sheet.notes.map((note) => {
          const text = message(note, t, format)
          const good = note.id === 'loop'
          const Icon = good ? CircleCheck : CircleAlert
          return text && (
            <li key={note.id + ('from' in note ? note.from : '')} className={good ? 'flex gap-1.5 text-success' : 'flex gap-1.5 text-warning'}>
              <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              {text}
            </li>
          )
        })}
      </ul>
      <p className="text-caption text-text-muted">{t.note}</p>
    </section>
  )
}
