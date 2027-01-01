import { ChartNoAxesColumn, CircleAlert, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { usePageShown } from '@/components/layout/kept-pages'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { Skeleton } from '@/components/ui/skeleton'
import { intlLocale, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { ENOUGH_ACCOUNTS, ENOUGH_REELS, rankReels, type CollectedReel, type RankedReel, type ReelField, type ReelInput } from '../../../../shared/reels'
import { ReelForm } from './reel-form'
import { ReelPaste } from './reel-paste'

/** Asks on the spot, in place of its button. The focus goes to Cancel, and back to the button after it. */
function ConfirmDelete({ name, question, confirm, onDelete, children }: {
  /** The accessible name of the button, which says what it deletes. */
  name: string; question: string; confirm: string; onDelete: () => Promise<void>; children: ReactNode
}) {
  const { m } = useI18n()
  const [asking, setAsking] = useState<boolean>()
  const [state, setState] = useState<'deleting' | 'failed'>()

  async function remove(): Promise<void> {
    if (state === 'deleting') return
    setState('deleting')
    // Once it is deleted, this row is gone.
    try { await onDelete() } catch { setState('failed') }
  }

  if (!asking) return <Button variant="ghost" className="px-3" aria-label={name} autoFocus={asking === false} onClick={() => setAsking(true)}>{children}</Button>
  return <div role="group" aria-label={question} className="grid min-w-0 gap-2">
    <p className="text-sm wrap-anywhere">{question}</p>
    {state === 'failed' && <p role="alert" className="text-sm text-danger">{m.research.operationFailed}</p>}
    <div className="flex flex-wrap gap-2">
      <Button variant="danger" loading={state === 'deleting'} onClick={() => void remove()}>{confirm}</Button>
      <Button variant="ghost" autoFocus disabled={state === 'deleting'} onClick={() => { setAsking(false); setState(undefined) }}>{m.research.cancel}</Button>
    </div>
  </div>
}

type Row = CollectedReel & Partial<Pick<RankedReel, 'multiple' | 'band'>>
type RowActions = {
  /** Resolves to false when another Reel of the workspace is the same. */
  onUpdate: (id: string, reel: ReelInput) => Promise<boolean>
  onDelete: (id: string) => Promise<void>
  /** The form closed, saved or not. */
  onClosed: (id: string) => void
}

function ReelRow({ reel, columns, onUpdate, onDelete, onClosed }: RowActions & { reel: Row; columns: number }) {
  const { locale, m } = useI18n()
  const t = m.reels
  const [editing, setEditing] = useState<ReelField>()
  const [linkFailed, setLinkFailed] = useState(false)
  const number = (value: number) => value.toLocaleString(intlLocale[locale])
  const day = (date: string | number, timeZone?: string) => new Date(date).toLocaleDateString(intlLocale[locale], { dateStyle: 'medium', timeZone })
  const { permalink, multiple, band } = reel
  /** Both in one update: the focus goes to a button that comes back with the row. */
  const close = () => { setEditing(undefined); onClosed(reel.id) }
  if (editing) return <tr className="border-b">
    <td colSpan={columns} className="p-2">
      <ReelForm reel={reel} focus={editing} onCancel={close} onSave={async (input) => {
        const saved = await onUpdate(reel.id, input)
        if (saved) close()
        return saved
      }} />
    </td>
  </tr>
  return <tr className="border-b align-top">
    {multiple !== undefined && band && <td className="p-2">
      <span className="block text-card-title tabular-nums">{number(multiple)}×</span>
      <Badge variant={band === 'signal' ? 'approved' : 'neutral'}>{t.bands[band]}</Badge>
    </td>}
    <th scope="row" className="p-2 font-normal @max-xl:mt-2">
      <span className="block font-medium wrap-anywhere">{reel.hook}</span>
      {permalink && <button type="button" className="text-primary underline" aria-label={`${t.open}: ${reel.hook}`} data-tooltip={permalink}
        onClick={() => void window.socialith.openExternal(permalink).then(() => setLinkFailed(false), () => setLinkFailed(true))}>{t.open}</button>}
      {linkFailed && <span role="alert" className="block text-danger">{m.research.proposals.linkFailed}</span>}
      <span className="block text-caption text-text-secondary">
        {/* A calendar date: read as UTC, or it can show the day before. */}
        {t.entered(day(reel.enteredAt))}{reel.publishedOn && ` · ${t.published(day(reel.publishedOn, 'UTC'))}`}
      </span>
    </th>
    <td data-label={t.fields.account} className="p-2 wrap-anywhere">@{reel.account}
      <span className="block text-caption text-text-secondary">{reel.followers === null ? t.noFollowers : t.followers(number(reel.followers))}</span>
    </td>
    <td data-label={t.viewsColumn} className="p-2 tabular-nums @xl:text-right">{number(reel.views)}
      <span className="block text-caption text-text-secondary">{reel.usualViews === null ? t.noUsual : t.usual(number(reel.usualViews))}</span>
    </td>
    <td className="p-2">
      <div className={cn('flex flex-wrap items-start gap-1 @xl:justify-end', band && '@max-xl:-ml-3')}>
        {/* data-edit: where the panel returns the focus to. */}
        {band ? <Button variant="ghost" className="px-3" data-edit={reel.id} aria-label={t.editReel(reel.hook)} data-tooltip={t.edit} onClick={() => setEditing('account')}><Pencil aria-hidden /></Button>
          : <Button variant="secondary" data-edit={reel.id} aria-label={`${t.addUsual}: ${reel.hook}`} onClick={() => setEditing('usualViews')}>{t.addUsual}</Button>}
        <ConfirmDelete name={`${t.delete}: ${reel.hook}`} question={t.deleteQuestion} confirm={t.delete} onDelete={() => onDelete(reel.id)}><Trash2 aria-hidden /></ConfirmDelete>
      </div>
    </td>
  </tr>
}

function ReelTable({ rows, labelledBy, ...actions }: RowActions & { rows: Row[]; labelledBy: string }) {
  const { m: { reels: t } } = useI18n()
  const ranked = rows.some(({ band }) => band)
  const th = 'border-b p-2 text-label'
  // Fixed widths: a question in the last column, or a long opening line, must not squeeze the others.
  return <table aria-labelledby={labelledBy} className="record-table w-full text-left text-sm @xl:table-fixed">
    <thead><tr>
      {ranked && <th scope="col" className={`${th} @xl:w-30`}>{t.multiple}</th>}
      <th scope="col" className={th}>{t.fields.hook}</th>
      <th scope="col" className={`${th} @xl:w-28 @3xl:w-52`}>{t.fields.account}</th>
      <th scope="col" className={`${th} @xl:w-32 @xl:text-right @3xl:w-40`}>{t.viewsColumn}</th>
      <th scope="col" className={`${th} @xl:w-28 @3xl:w-54`}><span className="sr-only">{t.actions}</span></th>
    </tr></thead>
    <tbody>{rows.map((reel) => <ReelRow key={reel.id} reel={reel} columns={ranked ? 5 : 4} {...actions} />)}</tbody>
  </table>
}

/** The two ways to enter Reels. Both stay mounted, so that going from one to the other loses no text. */
function AddReels({ reels, onAdd }: { reels: CollectedReel[]; onAdd: (reels: ReelInput[]) => Promise<number> }) {
  const { m: { reels: t } } = useI18n()
  /** Only at the start: the form must not close when the first Reel is added. */
  const [open] = useState(reels.length === 0)
  return <>
    <details open={open} className="min-w-0 border-t pt-4">
      <summary className="cursor-pointer text-card-title">{t.addOne}</summary>
      <div className="mt-3"><ReelForm onSave={async (reel) => await onAdd([reel]) > 0} /></div>
    </details>
    <details className="min-w-0 border-t pt-4">
      <summary className="cursor-pointer text-card-title">{t.paste}</summary>
      <div className="mt-3"><ReelPaste reels={reels} onAdd={onAdd} /></div>
    </details>
  </>
}

/** Reels of other accounts that the operator read on Instagram and entered by hand (YIN-86), ranked by shared/reels.ts. No AI and no network. */
export function ReelsPanel({ workspaceId, onOpenIdeas }: { workspaceId: string; onOpenIdeas: () => void }) {
  const { m } = useI18n()
  const t = m.reels
  const notes = m.notes.research
  const id = useId()
  const [reels, setReels] = useState<CollectedReel[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [notice, setNotice] = useState<keyof typeof t.notices>()
  /** The Reel whose edit button takes the focus, a new object each time. Without one, or when it has no such button, the heading does. */
  const [focus, setFocus] = useState<{ reelId?: string }>()
  const heading = useRef<HTMLHeadingElement>(null)
  const lists = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let active = true
    void window.socialith.listReels(workspaceId).then((items) => { if (active) { setReels(items); setFailed(false) } })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [workspaceId, attempt])
  usePageShown(() => setAttempt((value) => value + 1))
  // A saved Reel can move to another place or to the other table, and a deleted one is gone.
  useEffect(() => {
    if (!focus) return
    const edit = focus.reelId && lists.current?.querySelector<HTMLElement>(`[data-edit="${focus.reelId}"]`)
    ;(edit || heading.current)?.focus()
  }, [focus])

  const loadError = failed && <div className="grid justify-items-start gap-3">
    <p role="alert" className="text-danger">{t.loadFailed}</p>
    <Button variant="secondary" onClick={() => { setFailed(false); setAttempt((value) => value + 1) }}>{m.research.retry}</Button>
  </div>
  if (!reels) return loadError || <Skeleton label={m.research.loading} rows={5} className="[&>div]:h-10" />

  const { ranked, unranked, accounts, enough } = rankReels(reels)
  const byAccount = [...new Set(reels.map(({ account }) => account))].toSorted()
    .map((account) => ({ account, count: reels.filter((reel) => reel.account === account).length }))

  /** Every change returns the new list. */
  function show(items: CollectedReel[], done?: typeof notice): void {
    setReels(items)
    setFailed(false)
    setNotice(done)
  }

  async function add(items: ReelInput[]): Promise<number> {
    const result = await window.socialith.addReels(workspaceId, items)
    show(result.reels)
    return result.added
  }

  const actions: RowActions = {
    onClosed: (reelId) => setFocus({ reelId }),
    onUpdate: async (reelId, reel) => {
      // Before each change: the same words again would not be read out, and a failure would stand beside an old success.
      setNotice(undefined)
      const result = await window.socialith.updateReel(workspaceId, reelId, reel)
      if (result.kind === 'duplicate') return false
      show(result.reels, 'updated')
      return true
    },
    onDelete: async (reelId) => {
      const order = [...ranked, ...unranked]
      const at = order.findIndex((reel) => reel.id === reelId)
      setNotice(undefined)
      show(await window.socialith.deleteReel(workspaceId, reelId), 'deleted')
      setFocus({ reelId: (order[at + 1] ?? order[at - 1])?.id })
    }
  }

  async function deleteAccount(account: string): Promise<void> {
    setNotice(undefined)
    show(await window.socialith.deleteAccountReels(workspaceId, account), 'accountDeleted')
    setFocus({})
  }

  return (
    <section className="space-y-5">
      <Card className="grid min-w-0 grid-cols-1 gap-4">
        <div className="grid gap-2">
          <h2 ref={heading} tabIndex={-1} className="text-section-title outline-none">{t.heading}</h2>
          <div className="grid max-w-prose gap-2 text-sm text-text-secondary"><p>{t.hint}</p><p>{t.why}</p><p>{t.findUsual}</p></div>
        </div>
        <AddReels reels={reels} onAdd={add} />
      </Card>
      {loadError}
      {notice && <p role="status" className="text-success">{t.notices[notice]}</p>}
      {reels.length === 0 ? <Card className="flex items-start gap-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-button border bg-surface-raised text-text-secondary"><ChartNoAxesColumn aria-hidden className="size-5" /></span>
        <div className="min-w-0">
          <h3 className="text-card-title">{t.empty}</h3>
          <p className="text-text-secondary">{t.emptyBody} {notes.reelsUse}</p>
        </div>
      </Card> : <Card className="min-w-0">
        <div ref={lists} className="grid min-w-0 grid-cols-1 gap-4">
          <div className="grid gap-1">
            <div className="flex items-center gap-1">
              <h2 id={`${id}-ranking`} className="text-section-title">{t.ranking}</h2>
              <InfoNote about={t.ranking}><p>{notes.bands}</p><p>{notes.signal}</p></InfoNote>
            </div>
            <p className="text-sm text-text-secondary">{t.basis(ranked.length, accounts)}</p>
          </div>
          {ranked.length > 0 && <>
            {!enough && <p className="flex gap-2 rounded-input border border-warning/40 p-3 text-sm">
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" /><span className="min-w-0">{t.tooFew(ENOUGH_REELS, ENOUGH_ACCOUNTS)}</span>
            </p>}
            <div className="flex flex-wrap items-center gap-3 rounded-input border p-3">
              <p className="min-w-0 flex-1 basis-72 text-sm">{notes.reelsUse}</p>
              <Button variant="secondary" onClick={onOpenIdeas}>{t.openIdeas}</Button>
            </div>
            <ReelTable rows={ranked} labelledBy={`${id}-ranking`} {...actions} />
          </>}
          {unranked.length > 0 && <div className="grid min-w-0 grid-cols-1 gap-1">
            <h3 id={`${id}-unranked`} className="text-card-title">{t.unranked(unranked.length)}</h3>
            <p className="pb-2 text-sm text-text-secondary">{t.unrankedHint}</p>
            <ReelTable rows={unranked} labelledBy={`${id}-unranked`} {...actions} />
          </div>}
          <details className="min-w-0">
            <summary className="cursor-pointer text-label">{t.byAccount}</summary>
            <ul className="mt-2 divide-y border-y">
              {byAccount.map(({ account, count }) => <li key={account} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0 text-sm wrap-anywhere">@{account}</span>
                <ConfirmDelete name={t.deleteAccount(count, account)} question={t.deleteAccountQuestion(count, account)} confirm={t.deleteAll(count)}
                  onDelete={() => deleteAccount(account)}><Trash2 aria-hidden />{t.deleteAll(count)}</ConfirmDelete>
              </li>)}
            </ul>
          </details>
        </div>
      </Card>}
    </section>
  )
}
