import { Archive, Copy, PencilLine } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DateTimeInput } from '@/components/ui/date-time-input'
import { InfoNote } from '@/components/ui/info-note'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { AssetPanel } from '@/features/content-studio/asset-panel'
import { RenderProvenance } from '@/features/content-studio/render-provenance'
import { intlLocale, useI18n } from '@/i18n'
import { isOverdue, postState, wallTime, wallTimeFormatter, type EditorialDecision, type EditorialDetail, type EditorialPlan } from '../../../../shared/editorial'
import type { SocialAccount } from '../../../../shared/accounts'
import type { StudioError, StudioResult, StudioWorkspace } from '../../../../shared/studio'
import { OverdueMark, PublishedBefore, StateBadge } from './plan-slot'
import { deviceTimeZone, TimeZoneSelect } from './time-zone-select'

function ReviewPlanForm({ detail, accounts, disabled, submit }: {
  detail: EditorialDetail; accounts: SocialAccount[]; disabled: boolean; submit: (plan: EditorialPlan, accountId: string | null) => void
}) {
  const { m: { editorial, plan, publications } } = useI18n()
  const timeId = useId()
  // A slot follows the last time sent to review, so its own time is the most recent choice.
  const previous = detail.slotTime ?? detail.history[0]?.planned
  const [zone, setZone] = useState(previous?.timeZone ?? deviceTimeZone)
  const [time, setTime] = useState(previous ? wallTime(wallTimeFormatter(previous.timeZone), previous.at).slice(0, 16) : '')
  const last = detail.history[0]?.account?.id
  const [accountId, setAccountId] = useState(accounts.find(({ id }) => id === last)?.id ?? (accounts.length === 1 ? accounts[0]!.id : ''))
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault()
      submit(time ? { local: time, timeZone: zone } : null, accountId || null)
    }}>
      {accounts.length > 0 && <label className="grid min-w-0 gap-1 text-label">
        {publications.account}
        <NativeSelect required value={accountId} disabled={disabled} onChange={(event) => setAccountId(event.target.value)}>
          <option value="">{publications.chooseAccount}</option>
          {accounts.map(({ id, handle }) => <option key={id} value={id}>@{handle}</option>)}
        </NativeSelect>
      </label>}
      <div className="grid min-w-0 gap-1 text-label">
        <label htmlFor={timeId}>{editorial.plannedTime}</label>
        <DateTimeInput id={timeId} value={time} onValueChange={setTime} disabled={disabled} />
      </div>
      <TimeZoneSelect value={zone} onChange={setZone} disabled={disabled} />
      <Button type="submit" disabled={disabled} loading={disabled}>
        {detail.entry.status === 'draft' ? editorial.submit : editorial.resubmit}
      </Button>
      {detail.slotTime && detail.entry.status === 'draft' && <p className="basis-full text-caption text-text-muted">{plan.suggestedTime}</p>}
    </form>
  )
}

function ReviewHistory({ detail }: { detail: EditorialDetail }) {
  const { locale, m } = useI18n()
  if (!detail.history.length) return null
  const date = new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <details className="rounded-input border px-3 py-2">
      <summary className="cursor-pointer text-label">{m.editorial.history}</summary>
      <ul className="mt-2 divide-y">
        {detail.history.map((item) => {
          const label = item.decision === 'changesRequested' ? m.status.changesRequested :
            item.decision === 'approved' ? m.status.approved :
              item.id === detail.entry.review?.id ? m.status.inReview : m.editorial.superseded
          const planned = item.planned && new Intl.DateTimeFormat(intlLocale[locale], {
            dateStyle: 'medium', timeStyle: 'short', timeZone: item.planned.timeZone
          }).format(item.planned.at)
          return (
            <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-label">
              <span className="min-w-0 break-words">{[m.studio.version(item.revision), label, item.account && `@${item.account.handle}`].filter(Boolean).join(' · ')}</span>
              <span className="text-text-secondary">{date.format(item.decidedAt ?? item.submittedAt)}</span>
              {planned && <span className="basis-full text-text-muted">{planned} ({item.planned?.timeZone})</span>}
            </li>
          )
        })}
      </ul>
    </details>
  )
}

export function EditorialReviewDialog({ workspace, draftId, onClose, onEdit }: {
  workspace: StudioWorkspace; draftId: string; onClose: () => void
  /** Closes the review and opens the draft in Content Studio. */
  onEdit: () => void
}) {
  const { locale, m } = useI18n()
  const { editorial, studio } = m
  const dialog = useRef<HTMLDialogElement>(null)
  const waiting = useRef(false)
  const [detail, setDetail] = useState<EditorialDetail>()
  const [error, setError] = useState<StudioError>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const [now] = useState(Date.now)
  const review = detail?.entry.review

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { element?.close() }
  }, [])

  useEffect(() => {
    let active = true
    void window.socialith.readEditorialDetail(workspace.id, draftId).then((result) => {
      if (!active) return
      if (result.ok) setDetail(result.value)
      else setError(result.error)
    }).catch(() => { if (active) setError('operationFailed') })
    return () => { active = false }
  }, [workspace.id, draftId, reload])

  async function run<T>(action: () => Promise<StudioResult<T>>, done: (value: T) => void): Promise<void> {
    if (waiting.current) return
    waiting.current = true
    setBusy(true)
    setError(undefined)
    setNotice('')
    try {
      const result = await action()
      if (!result.ok) setError(result.error)
      else done(result.value)
    } catch {
      setError('operationFailed')
    } finally {
      waiting.current = false
      setBusy(false)
    }
  }

  /** Null when the operator did not confirm. */
  const show = (value: EditorialDetail | null) => { if (value) setDetail(value) }
  const ref = review && detail && { draftId, versionId: detail.version.id, reviewId: review.id }

  function decide(decision: EditorialDecision): void {
    if (ref) void run(() => window.socialith.decideEditorialReview(workspace.id, ref, decision, locale), show)
  }

  // Sent for an account that is no longer the one it names: the version is a draft again.
  const last = detail?.history[0]
  const lostAccount = !review && last?.versionId === detail?.version.id && last?.account?.current === false ? last.account.handle : undefined
  const stale = error === 'reviewChanged' || error === 'draftArchived'
  const planned = detail?.entry.time
  const planLabel = planned ? new Intl.DateTimeFormat(intlLocale[locale], {
    dateStyle: 'medium', timeStyle: 'short', timeZone: planned.timeZone
  }).format(planned.at) + ` (${planned.timeZone})` : editorial.noTime

  return (
    <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); if (!waiting.current) onClose() }}
      aria-labelledby="editorial-review-title"
      className="m-auto max-h-[92dvh] w-[min(60rem,calc(100%-1rem))] overflow-y-auto rounded-dialog border bg-surface p-4 text-text backdrop:bg-black/50 md:p-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-section-title" id="editorial-review-title">{editorial.review}</h2>
        <Button variant="secondary" disabled={busy} onClick={onClose}>{editorial.close}</Button>
      </header>
      {detail ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b pb-3">
            <div className="flex min-w-0 items-center gap-1">
              <StateBadge state={postState(detail.entry)} />
              <InfoNote about={editorial.review}><p>{m.notes.create.review}</p></InfoNote>
            </div>
            {isOverdue(detail.entry, now) && <OverdueMark />}
            <span className="text-label">{studio.version(detail.version.number)}</span>
            <PublishedBefore value={detail.entry.publishedBefore} />
            <span className="min-w-0 break-words text-text-secondary">{editorial.target}: {editorial.manualTarget(workspace.name, detail.entry.status === 'published' ? undefined : review?.account?.handle)}</span>
            {(review || planned) && <span className="text-text-secondary">{planLabel}</span>}
          </div>
          <div className="grid items-start gap-4 md:grid-cols-2">
            <div className="min-w-0 space-y-4">
              <div className="space-y-1">
                <h3 className="text-label">{studio.caption}</h3>
                <p className="whitespace-pre-wrap break-words">{detail.version.caption}</p>
              </div>
              {detail.version.script && <div className="space-y-1">
                <h3 className="text-label">{studio.script}</h3>
                <p className="whitespace-pre-wrap break-words text-text-secondary">{detail.version.script}</p>
              </div>}
              <RenderProvenance version={detail.version} />
            </div>
            <AssetPanel key={detail.version.id} workspaceId={workspace.id} assets={detail.assets} assetIds={detail.version.assetIds}
              onChange={() => {}} onImport={() => {}} readOnly disabled importing={false} />
          </div>
          {!stale && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" disabled={busy} onClick={onEdit}><PencilLine aria-hidden />{m.plan.openDraft}</Button>
              {ref && detail.entry.status === 'approved' && <Button variant="secondary" disabled={busy}
                onClick={() => void run(() => window.socialith.copyApprovedCaption(workspace.id, ref), () => setNotice(editorial.captionCopied))}>
                <Copy aria-hidden />{editorial.copyCaption}</Button>}
              <Button variant="ghost" title={editorial.archiveHint} disabled={busy}
                onClick={() => void run(() => window.socialith.archiveDraft(workspace.id, draftId), onClose)}><Archive aria-hidden />{editorial.archive}</Button>
              <p role="status" className="text-success">{notice}</p>
            </div>
          )}
          {!stale && lostAccount && <p className="break-words text-warning">{editorial.accountChanged(`@${lostAccount}`)}</p>}
          {!stale && detail.entry.status === 'inReview' && (
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => decide('approved')}>{editorial.approve}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => decide('changesRequested')}>{editorial.requestChanges}</Button>
            </div>
          )}
          {!stale && detail.entry.status !== 'published' && (
            <details key={review?.id ?? detail.version.id} open={detail.entry.status === 'draft'} className="rounded-input border p-3">
              <summary className="cursor-pointer [details[open]>&]:mb-3 text-label">{workspace.accounts.length
                ? detail.entry.status === 'draft' ? editorial.planAndAccount : editorial.changePlanAndAccount
                : detail.entry.status === 'draft' ? editorial.plannedTime : editorial.changePlan}</summary>
              <ReviewPlanForm detail={detail} accounts={workspace.accounts} disabled={busy} submit={(plan, accountId) => void run(() =>
                window.socialith.submitEditorialReview(workspace.id, { draftId, versionId: detail.version.id }, plan, accountId), show)} />
            </details>
          )}
          <ReviewHistory detail={detail} />
        </div>
      ) : !error && <Skeleton label={studio.loading} rows={8} className="[&>div]:h-8" />}
      {error && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p role="alert" className="text-danger">{studio.errors[error]}</p>
          {(stale || !detail) && <Button variant="secondary" onClick={() => {
            setDetail(undefined)
            setError(undefined)
            setReload(reload + 1)
          }}>{editorial.reload}</Button>}
        </div>
      )}
    </dialog>
  )
}
