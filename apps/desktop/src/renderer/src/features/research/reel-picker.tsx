import { CircleAlert } from 'lucide-react'
import { intlLocale, useI18n } from '@/i18n'
import { ENOUGH_ACCOUNTS, ENOUGH_REELS, type CollectedReel, type rankReels } from '../../../../shared/reels'
import { MAX_SENT_REELS } from '../../../../shared/research'

/** The ranked Reels to take as examples in a run. None is picked until the operator does. */
export function ReelPicker({ ranking: { ranked, accounts, enough }, picked, disabled, onChange }: {
  ranking: ReturnType<typeof rankReels<CollectedReel>>; picked: string[]; disabled: boolean; onChange: (picked: string[]) => void
}) {
  const { locale, m: { reels, research: { proposals: t } } } = useI18n()
  const full = picked.length >= MAX_SENT_REELS
  if (ranked.length === 0) return <div className="grid min-w-0 content-start gap-1 @md:col-span-2">
    <p className="text-label">{t.reels}</p>
    <p className="text-sm text-text-secondary">{t.noRankedReels}</p>
  </div>
  return <fieldset disabled={disabled} className="grid min-w-0 grid-cols-1 gap-1 @md:col-span-2">
    <legend className="mb-1 text-label">{t.reels}</legend>
    <p className="text-caption text-text-secondary">{t.reelsHint}</p>
    <p className="text-caption text-text-secondary">{reels.basis(ranked.length, accounts)}</p>
    {!enough && <p className="flex gap-1.5 text-caption"><CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0 text-warning" /><span className="min-w-0">{reels.tooFew(ENOUGH_REELS, ENOUGH_ACCOUNTS)}</span></p>}
    <ul className="max-h-64 divide-y overflow-y-auto overscroll-contain rounded-input border px-3">
      {ranked.map(({ id, multiple, band, hook, account, enteredAt }) => {
        const checked = picked.includes(id)
        return <li key={id}><label className="flex items-start gap-3 py-2 text-sm">
          <input type="checkbox" className="mt-0.5 shrink-0" checked={checked} disabled={disabled || (full && !checked)}
            onChange={() => onChange(checked ? picked.filter((item) => item !== id) : [...picked, id])} />
          <span className="min-w-12 shrink-0 font-medium tabular-nums">{multiple.toLocaleString(intlLocale[locale])}×</span>
          <span className="min-w-0 flex-1 wrap-anywhere"><span className="line-clamp-3">{hook}</span>
            <span className="block text-caption text-text-secondary">@{account} · {reels.bands[band]} · {reels.entered(new Date(enteredAt).toLocaleDateString(intlLocale[locale], { dateStyle: 'medium' }))}</span>
          </span>
        </label></li>
      })}
    </ul>
    <p role="status" className="text-caption text-text-secondary">{t.pickedReels(picked.length, MAX_SENT_REELS)}</p>
  </fieldset>
}
