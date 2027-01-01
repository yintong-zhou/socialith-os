import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DateTimeInput } from '@/components/ui/date-time-input'
import { InfoNote } from '@/components/ui/info-note'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { deviceTimeZone, TimeZoneSelect } from '@/features/editorial/time-zone-select'
import { intlLocale, useI18n } from '@/i18n'
import type { SocialAccount } from '../../../../shared/accounts'
import type { ApprovedVersion, PublicationInput } from '../../../../shared/publications'

/** Records a post the operator already published by hand. It publishes nothing. */
export function PublicationForm({ approved, accounts, initialReviewId, busy, onSubmit, onCancel }: {
  approved: ApprovedVersion[]; accounts: SocialAccount[]; initialReviewId?: string; busy: boolean
  onSubmit: (input: PublicationInput) => void; onCancel: () => void
}) {
  const { locale, m } = useI18n()
  const t = m.publications
  const notes = m.notes.measure.analytics
  const id = useId()
  const [reviewId, setReviewId] = useState(() => approved.find((item) => item.reviewId === initialReviewId && !item.recorded)?.reviewId ?? '')
  /** The account a version was approved for, unless it left the workspace. Only a suggestion: the record says where the post really went. */
  const target = (id: string) => accounts.find((account) => account.id === approved.find((item) => item.reviewId === id)?.accountId)
  const suggested = (id: string) => target(id)?.id ?? (accounts.length === 1 ? accounts[0]!.id : '')
  const [accountId, setAccountId] = useState(() => suggested(reviewId))
  const approvedFor = target(reviewId)
  const [permalink, setPermalink] = useState('')
  const [time, setTime] = useState('')
  const [timeZone, setTimeZone] = useState(deviceTimeZone)
  const [boosted, setBoosted] = useState(false)
  const date = new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <form className="grid grid-cols-1 gap-4" onSubmit={(event) => {
      event.preventDefault()
      onSubmit({ reviewId, permalink, publishedAt: { local: time, timeZone }, boosted, ...(accountId && { accountId }) })
    }}>
      <p className="text-text-secondary">{t.formHint}</p>
      <div className="grid min-w-0 grid-cols-1 gap-1">
        <div className="flex items-center gap-1">
          <label htmlFor={`${id}-version`} className="text-label">{t.version}</label>
          <InfoNote about={t.version}><p>{notes.version}</p></InfoNote>
        </div>
        <NativeSelect id={`${id}-version`} className="w-full" required value={reviewId} disabled={busy} onChange={(event) => {
          setReviewId(event.target.value)
          setAccountId(suggested(event.target.value))
        }}>
          <option value="">{t.chooseVersion}</option>
          {approved.map((item) => (
            <option key={item.reviewId} value={item.reviewId}>
              {t.versionOption(item.caption.trim().split('\n')[0]!.slice(0, 60) || m.studio.untitled, item.revision, date.format(item.approvedAt))}
              {item.recorded ? ` · ${t.alreadyRecorded}` : ''}
            </option>
          ))}
        </NativeSelect>
      </div>
      {accounts.length > 0 && <label className="grid min-w-0 grid-cols-1 gap-1 text-label">
        {t.account}
        <NativeSelect className="w-full" required value={accountId} disabled={busy} onChange={(event) => setAccountId(event.target.value)}>
          <option value="">{t.chooseAccount}</option>
          {accounts.map(({ id, handle }) => <option key={id} value={id}>@{handle}</option>)}
        </NativeSelect>
        {approvedFor && accountId !== approvedFor.id && <span className="text-caption text-warning">{t.approvedFor(`@${approvedFor.handle}`)}</span>}
      </label>}
      <div className="grid min-w-0 grid-cols-1 gap-1">
        <div className="flex items-center gap-1">
          <label htmlFor={`${id}-link`} className="text-label">{t.permalink}</label>
          <InfoNote about={t.permalink}><p>{notes.permalink}</p></InfoNote>
        </div>
        <Input id={`${id}-link`} type="url" required maxLength={500} placeholder="https://www.instagram.com/p/…" value={permalink} disabled={busy}
          onChange={(event) => setPermalink(event.target.value)} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid min-w-0 max-w-full grid-cols-1 gap-1 text-label">
          <label htmlFor={`${id}-time`}>{t.publishedAt}</label>
          <DateTimeInput id={`${id}-time`} required value={time} disabled={busy} onValueChange={setTime} />
        </div>
        <TimeZoneSelect value={timeZone} onChange={setTimeZone} disabled={busy} />
      </div>
      <div className="flex items-center gap-1">
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-primary" checked={boosted} disabled={busy} onChange={(event) => setBoosted(event.target.checked)} />
          {t.boosted}
        </label>
        <InfoNote about={t.boosted}><p>{notes.boosted}</p></InfoNote>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy} loading={busy}>{busy ? m.studio.saving : t.save}</Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>{t.cancel}</Button>
      </div>
    </form>
  )
}
