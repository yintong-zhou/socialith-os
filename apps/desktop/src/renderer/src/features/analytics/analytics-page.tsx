import { Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { useI18n } from '@/i18n'
import type { PublicationLibrary } from '../../../../shared/publications'
import type { StudioError, StudioResult, StudioWorkspace } from '../../../../shared/studio'
import { PublicationCard } from './publication-card'
import { PublicationForm } from './publication-form'

export function AnalyticsPage({ workspace: { id: workspaceId, accounts }, initialReviewId, onOpenPublishing, onOpenAccounts }: {
  workspace: StudioWorkspace; initialReviewId?: string; onOpenPublishing: () => void; onOpenAccounts: () => void
}) {
  const { m } = useI18n()
  const t = m.publications
  const notes = m.notes.measure.analytics
  const [library, setLibrary] = useState<PublicationLibrary>()
  const [error, setError] = useState<StudioError>()
  // Where the last action started, so its error shows next to it: a post id or the form.
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [adding, setAdding] = useState(Boolean(initialReviewId))
  const [attempt, setAttempt] = useState(0)
  // ponytail: refreshed on load and after each save; tick it if windows must open while the page stays untouched.
  const [now, setNow] = useState(Date.now)
  // 'all', 'none' (posts without an account) or an account id. It filters only: reach never adds up across accounts (EXPERIMENTS.md, section 2).
  const [filter, setFilter] = useState('all')
  const waiting = useRef(false)

  useEffect(() => {
    let active = true
    void window.socialith.listPublications(workspaceId).then((result) => {
      if (!active) return
      setNow(Date.now())
      if (result.ok) setLibrary(result.value)
      else setError(result.error)
    }).catch(() => { if (active) setError('operationFailed') })
    return () => { active = false }
  }, [workspaceId, attempt])

  async function run(from: string, action: () => Promise<StudioResult<PublicationLibrary>>): Promise<boolean> {
    if (waiting.current) return false
    waiting.current = true
    setBusy(true)
    setTarget(from)
    setError(undefined)
    setSaved(false)
    try {
      const result = await action()
      if (result.ok) {
        setLibrary(result.value)
        setNow(Date.now())
        setSaved(true)
      } else setError(result.error)
      return result.ok
    } catch {
      setError('operationFailed')
      return false
    } finally {
      waiting.current = false
      setBusy(false)
    }
  }

  const { socialith } = window
  const message = error && m.studio.errors[error]
  const shown = library?.publications.filter(({ accountId }) => filter === 'all' || (accountId ?? 'none') === filter) ?? []
  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-1">
            <h1 className="text-page-title">{t.title}</h1>
            <InfoNote about={t.title}><p>{notes.page}</p></InfoNote>
          </div>
          <p className="mt-1 text-text-secondary">{t.subtitle}</p>
        </div>
        {library && library.approved.length > 0 && !adding && <Button disabled={busy} onClick={() => setAdding(true)}><Plus aria-hidden />{t.record}</Button>}
      </header>
      {message && !library && <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-danger">{message}</p>
        <Button variant="secondary" onClick={() => { setError(undefined); setAttempt(attempt + 1) }}>{m.studio.retry}</Button>
      </div>}
      {saved && <p role="status" className="text-success">{t.saved}</p>}
      {!library && !error && <Skeleton label={m.studio.loading} rows={6} className="[&>div]:h-12" />}
      {library && adding && library.approved.length > 0 && (
        <Card className="space-y-3">
          <h2 className="text-section-title">{t.record}</h2>
          <PublicationForm approved={library.approved} accounts={accounts} initialReviewId={initialReviewId} busy={busy} onCancel={() => setAdding(false)}
            onSubmit={(input) => void run('form', () => socialith.recordPublication(workspaceId, input)).then((ok) => {
              if (!ok) return
              setAdding(false)
              setFilter('all')
            })} />
          {message && target === 'form' && <p role="alert" className="text-danger">{message}</p>}
        </Card>
      )}
      {library?.publications.length === 0 && !adding && (
        <Card className="space-y-3">
          <p className="text-text-secondary">{library.approved.length ? t.empty : t.noApproved}</p>
          {!library.approved.length && <Button variant="secondary" onClick={onOpenPublishing}>{t.openPublishing}</Button>}
        </Card>
      )}
      {library && library.publications.length > 0 && (accounts.length > 0 ? (
        <label className="flex flex-wrap items-center gap-3 text-label">
          {t.account}
          <NativeSelect value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="all">{t.allAccounts}</option>
            {accounts.map(({ id, handle }) => <option key={id} value={id}>@{handle}</option>)}
            <option value="none">{t.noAccount}</option>
          </NativeSelect>
        </label>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-text-secondary">{t.addAccounts}</p>
          <Button variant="secondary" onClick={onOpenAccounts}>{t.manageAccounts}</Button>
        </div>
      ))}
      {library && library.publications.length > 0 && shown.length === 0 && <p className="text-text-secondary">{t.noneForAccount}</p>}
      {/* Once for the page: every card below has the same table. */}
      {shown.length > 0 && (
        <ul aria-label={notes.howToRead} className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-text-secondary">
          {[notes.windows, notes.counts, notes.rates, notes.quality].map(({ title, body }) => (
            <li key={title} className="flex items-center gap-1">{title}<InfoNote about={title}><p>{body}</p></InfoNote></li>
          ))}
        </ul>
      )}
      {shown.length > 0 && (
        <ul className="grid grid-cols-1 items-start gap-4 @6xl:grid-cols-2">
          {shown.map((publication) => (
            <li key={publication.id} className="min-w-0 only:col-span-full">
              <PublicationCard publication={publication} accounts={accounts} now={now} busy={busy} error={target === publication.id ? message : undefined}
                onSnapshot={(input) => run(publication.id, () => socialith.saveMetricSnapshot(workspaceId, input))}
                onAccount={(accountId) => void run(publication.id, () => socialith.setPublicationAccount(workspaceId, publication.id, accountId))}
                onBoosted={(boosted) => void run(publication.id, () => socialith.setPublicationBoosted(workspaceId, publication.id, boosted))}
                onRemove={() => void run(publication.id, () => socialith.removePublication(workspaceId, publication.id))} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
