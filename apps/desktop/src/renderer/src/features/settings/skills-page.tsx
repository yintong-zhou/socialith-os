import { Check, CircleX, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { usePageShown } from '@/components/layout/kept-pages'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { intlLocale, useI18n } from '@/i18n'
import { CLI_PROVIDERS } from '../../../../shared/ai-provider'
import { SKILL_ROLES, type InstalledSkill, type InstalledSkills, type PinnedSkill, type PinnedSource, type SkillRef } from '../../../../shared/skills'

const verdicts = { allowed: 'neutral', restricted: 'inReview', rejected: 'failed' } as const

/** The skills the app relies on, and the ones in the operator's accounts, which its AI features leave off (YIN-79). */
export function SkillsPage() {
  return <div className="grid min-w-0 grid-cols-1 gap-5"><PinnedSkills /><AccountSkills /></div>
}

function PinnedSkills() {
  const { m } = useI18n()
  const t = m.skills
  const [sources, setSources] = useState<PinnedSource[]>()
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<'loadError' | 'saveError' | 'linkError'>()

  useEffect(() => {
    let active = true
    window.socialith.listPinnedSkills().then((value) => { if (active) { setSources(value); setError(undefined) } },
      () => { if (active) setError('loadError') })
    return () => { active = false }
  }, [attempt])
  usePageShown(() => setAttempt((value) => value + 1))

  async function toggle(ref: SkillRef, enabled: boolean) {
    setBusy(ref.skillName)
    setError(undefined)
    try {
      await window.socialith.setSkillEnabled(ref, enabled)
      setSources((items) => items?.map((source) => source.id !== ref.sourceId ? source
        : { ...source, skills: source.skills.map((skill) => skill.name === ref.skillName ? { ...skill, enabled } : skill) }))
    } catch { setError('saveError') } finally { setBusy(undefined) }
  }

  return (
    <Card className="grid min-w-0 grid-cols-1 gap-4">
      <div className="grid gap-1">
        <div className="flex items-center gap-1">
          <h1 className="text-section-title">{t.usedTitle}</h1>
          <InfoNote about={t.usedTitle}><p>{m.notes.measure.settings.skills}</p></InfoNote>
        </div>
        <p className="text-sm text-text-secondary">{t.usedHint}</p>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{t[error]}</p>}
      {!sources && (error
        ? <Button variant="secondary" className="justify-self-start" onClick={() => setAttempt((value) => value + 1)}>{t.retry}</Button>
        : <Skeleton label={t.loading} rows={6} className="[&>div]:h-14" />)}
      {sources?.map((source) => (
        <div key={source.id} className="grid min-w-0 gap-1">
          <SourceLine source={source} onFailed={() => setError('linkError')} />
          <ul className="grid min-w-0">
            {source.skills.map((skill) => <PinnedRow key={skill.name} skill={skill} busy={busy === skill.name}
              onToggle={(enabled) => void toggle({ sourceId: source.id, skillName: skill.name }, enabled)} />)}
          </ul>
        </div>
      ))}
    </Card>
  )
}

function SourceLine({ source, onFailed }: { source: PinnedSource; onFailed: () => void }) {
  const { m, locale } = useI18n()
  const t = m.skills
  // A calendar date: read as UTC, or it can show the day before.
  const audited = new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(source.auditedOn))
  return (
    <p className="text-caption text-text-secondary">
      <button type="button" className="text-primary underline" onClick={() => void window.socialith.openExternal(source.repository).catch(onFailed)}>
        {source.id}
      </button>
      {' · '}{t.commit} <code data-tooltip={source.commit}>{source.commit.slice(0, 7)}</code>
      {' · '}{t.license(source.license)}{' · '}{t.audited(audited)}
    </p>
  )
}

function PinnedRow({ skill, busy, onToggle }: { skill: PinnedSkill; busy: boolean; onToggle: (enabled: boolean) => void }) {
  const { m } = useI18n()
  const t = m.skills
  const { name, description, verdict, restrictions, matchesPin, enabled } = skill
  const role = SKILL_ROLES[name]
  const translated: Partial<Record<string, string>> = t.restrictionTexts
  return (
    <li className="grid min-w-0 gap-2 border-b py-4 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-mono text-sm font-medium">{name}</h2>
        <Badge variant={verdicts[verdict]}>{t.verdicts[verdict]}</Badge>
        <Badge variant={matchesPin ? 'approved' : 'failed'}>
          {matchesPin ? <Check aria-hidden /> : <CircleX aria-hidden />}{matchesPin ? t.matches : t.differs}
        </Badge>
        <label className="ml-auto flex items-center gap-2 text-label">
          <input type="checkbox" role="switch" className="size-4 accent-primary" aria-label={t.toggle(name)} checked={enabled}
            disabled={busy || verdict === 'rejected'} onChange={(event) => onToggle(event.target.checked)} />
          <span aria-hidden>{enabled ? t.on : t.off}</span>
        </label>
      </div>
      <p className="text-sm">{t.stagesLabel}: {role?.stages.map((stage) => t.stages[stage]).join(', ') ?? '—'}. {t.uses[role?.use ?? 'none']}</p>
      {!matchesPin && <p className="text-sm text-danger">{t.differsHint}</p>}
      {(description || restrictions.length > 0) && (
        <details>
          <summary className="cursor-pointer text-caption text-text-secondary">{t.details(restrictions.length)}</summary>
          <div className="mt-2 grid gap-2 text-sm text-text-secondary">
            {/* The author's own words, in English. */}
            {description && <p lang="en">{description}</p>}
            {restrictions.length > 0 && <ul className="grid list-disc gap-1 pl-5">
              {restrictions.map((text) => <li key={text}>{translated[text] ?? text}</li>)}
            </ul>}
          </div>
        </details>
      )}
    </li>
  )
}

function AccountSkills() {
  const { m } = useI18n()
  const t = m.skills
  const [skills, setSkills] = useState<InstalledSkills>()
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let active = true
    window.socialith.listInstalledSkills().then((value) => { if (active) { setSkills(value); setFailed(false) } },
      () => { if (active) setFailed(true) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt])

  function refresh() {
    setLoading(true)
    setAttempt((value) => value + 1)
  }
  usePageShown(refresh)

  return (
    <Card className="grid min-w-0 grid-cols-1 gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 basis-56 gap-1">
          <div className="flex items-center gap-1">
            <h1 className="text-section-title">{t.accountTitle}</h1>
            <InfoNote about={t.accountTitle}><p>{t.accountAudit}</p></InfoNote>
          </div>
          <p className="text-sm text-text-secondary">{t.accountHint}</p>
        </div>
        <Button variant="secondary" loading={loading} disabled={loading} onClick={refresh}>
          {!loading && <RefreshCw aria-hidden />}{loading ? t.loading : t.refresh}
        </Button>
      </div>
      {failed && <p role="alert" className="text-sm text-danger">{t.accountError}</p>}
      {!skills && loading && <Skeleton label={t.loading} rows={2} className="[&>div]:h-10" />}
      {skills && <>
        <label className="grid gap-1 text-label">{t.search}
          <Input type="search" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        {CLI_PROVIDERS.map((provider) => <AccountList key={provider} name={t.accounts[provider]} skills={skills[provider]} query={query.trim().toLowerCase()} />)}
      </>}
    </Card>
  )
}

/** Names and descriptions come from files on this computer: plain text, never a link. */
function AccountList({ name, skills, query }: { name: string; skills: InstalledSkill[]; query: string }) {
  const { m } = useI18n()
  const t = m.skills
  const [open, setOpen] = useState(false)
  const shown = skills.filter((skill) => `${skill.name} ${skill.description ?? ''}`.toLowerCase().includes(query))
  if (skills.length === 0) return <p className="text-sm text-text-secondary">{name}: {t.none}</p>
  return (
    <details className="min-w-0" open={open || query !== ''} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium">{name} · {t.count(shown.length, skills.length)}</summary>
      {shown.length === 0 ? <p className="mt-2 text-sm text-text-secondary">{t.noMatch}</p> : (
        <ul className="mt-2 max-h-[30rem] overflow-y-auto overscroll-contain rounded-input border px-3">
          {shown.map((skill) => (
            <li key={skill.name} className="grid min-w-0 gap-1 border-b py-3 last:border-b-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 font-mono text-sm break-words">{skill.name}</span>
                <Badge>{t.origins[skill.origin]}</Badge>
              </div>
              {skill.description
                ? <p className="line-clamp-3 text-sm text-text-secondary">{skill.description}</p>
                : <p className="text-sm text-warning">{t.unreadable}</p>}
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}
