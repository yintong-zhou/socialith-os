import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { Input } from '@/components/ui/input'
import { WorkspaceForm } from '@/features/content-studio/content-studio'
import { useI18n } from '@/i18n'
import { ACCOUNT_FOCUS_MAX, accountHandle, accountInput, type AccountInput, type SocialAccount } from '../../../../shared/accounts'
import type { StudioError, StudioResult, StudioWorkspace } from '../../../../shared/studio'

/** Resolves to true when the change was saved. */
type Run = (action: () => Promise<StudioResult<StudioWorkspace[] | null>>) => Promise<boolean>

function RenameForm({ workspace, busy, run, onDone }: { workspace: StudioWorkspace; busy: boolean; run: Run; onDone: () => void }) {
  const { m } = useI18n()
  const t = m.workspaces
  const [name, setName] = useState(workspace.name)
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault()
      void run(() => window.socialith.renameWorkspace(workspace.id, name)).then((saved) => { if (saved) onDone() })
    }}>
      <label className="grid min-w-0 flex-1 basis-44 gap-1 text-label">
        {m.studio.workspaceName}
        <Input autoFocus required maxLength={80} value={name} disabled={busy} onChange={(event) => setName(event.target.value)} />
      </label>
      <Button type="submit" disabled={busy || !name.trim()} loading={busy}>{busy ? m.studio.saving : t.save}</Button>
      <Button variant="ghost" disabled={busy} onClick={onDone}>{t.cancel}</Button>
    </form>
  )
}

function AccountForm({ account, busy, onSubmit, onCancel }: {
  account?: SocialAccount; busy: boolean; onSubmit: (input: AccountInput) => void; onCancel: () => void
}) {
  const { m: { studio, workspaces: t } } = useI18n()
  const [handle, setHandle] = useState(account?.handle ?? '')
  const [focus, setFocus] = useState(account?.focus ?? '')
  const [invalid, setInvalid] = useState(false)
  return (
    <form className="grid gap-3" noValidate onSubmit={(event) => {
      event.preventDefault()
      // ponytail: Instagram is the only platform (PLATFORMS). Add a select here with the second one.
      const parsed = accountInput.safeParse({ platform: 'instagram', handle, focus })
      setInvalid(!parsed.success)
      if (parsed.success) onSubmit(parsed.data)
    }}>
      <div className="grid gap-3 @md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <label className="grid content-start gap-1 text-label">
          {t.handle}
          <Input autoFocus required maxLength={40} placeholder="@name" autoComplete="off" spellCheck={false} value={handle} disabled={busy}
            aria-invalid={invalid || undefined} onChange={(event) => { setHandle(event.target.value); setInvalid(false) }} />
        </label>
        <label className="grid content-start gap-1 text-label">
          {t.focus}
          <Input maxLength={ACCOUNT_FOCUS_MAX} placeholder={t.focusExample} value={focus} disabled={busy}
            onChange={(event) => setFocus(event.target.value)} />
        </label>
      </div>
      {invalid && <p role="alert" className="text-danger">{t.handleInvalid}</p>}
      {account && !invalid && accountHandle.safeParse(handle).data !== account.handle && <p className="text-warning">{t.renameHint}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || !handle.trim()} loading={busy}>{busy ? studio.saving : account ? t.save : t.addAccount}</Button>
        <Button variant="ghost" disabled={busy} onClick={onCancel}>{t.cancel}</Button>
      </div>
    </form>
  )
}

function AccountRow({ workspaceId, account, busy, run }: { workspaceId: string; account: SocialAccount; busy: boolean; run: Run }) {
  const { m } = useI18n()
  const t = m.workspaces
  const [mode, setMode] = useState<'view' | 'edit' | 'remove'>('view')
  const name = `@${account.handle}`
  if (mode === 'edit') {
    return <AccountForm account={account} busy={busy} onCancel={() => setMode('view')} onSubmit={(input) =>
      void run(() => window.socialith.saveAccount(workspaceId, account.id, input)).then((saved) => { if (saved) setMode('view') })} />
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1 basis-44">
        <p className="break-all font-medium">{name} <span className="font-normal text-text-secondary">· {m.studio.platforms[account.platform]}</span></p>
        {account.focus && <p className="break-words text-text-secondary">{account.focus}</p>}
        {mode === 'remove' && <p className="mt-1 text-warning">{t.removeHint}</p>}
      </div>
      {mode === 'remove' ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="danger" disabled={busy} onClick={() => void run(() => window.socialith.removeAccount(workspaceId, account.id))}>
            {t.confirmRemove(name)}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => setMode('view')}>{t.cancel}</Button>
        </div>
      ) : (
        <div className="flex">
          <Button variant="icon" disabled={busy} aria-label={t.editAccount(name)} title={t.editAccount(name)} onClick={() => setMode('edit')}>
            <Pencil aria-hidden />
          </Button>
          <Button variant="icon" disabled={busy} aria-label={t.removeAccount(name)} title={t.removeAccount(name)} onClick={() => setMode('remove')}>
            <Trash2 aria-hidden />
          </Button>
        </div>
      )}
    </div>
  )
}

function WorkspaceCard({ workspace, active, onChange }: {
  workspace: StudioWorkspace; active: boolean; onChange: (items: StudioWorkspace[]) => void
}) {
  const { locale, m } = useI18n()
  const t = m.workspaces
  const [renaming, setRenaming] = useState(false)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<StudioError>()
  const waiting = useRef(false)

  const run: Run = async (action) => {
    if (waiting.current) return false
    waiting.current = true
    setBusy(true)
    setError(undefined)
    try {
      const result = await action()
      if (!result.ok) setError(result.error)
      else if (result.value) onChange(result.value)
      return result.ok
    } catch {
      setError('operationFailed')
      return false
    } finally {
      waiting.current = false
      setBusy(false)
    }
  }

  return (
    // Any click in the card, Cancel included, clears the error of the action before it. Enter in a form clicks its submit button.
    <Card className="grid gap-4" aria-label={workspace.name} onClickCapture={() => setError(undefined)}>
      {renaming ? <RenameForm workspace={workspace} busy={busy} run={run} onDone={() => setRenaming(false)} /> : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h2 className="min-w-0 break-words text-card-title">{workspace.name}</h2>
            {active && <Badge>{t.active}</Badge>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => setRenaming(true)}>{t.rename}</Button>
            <Button variant="danger" disabled={busy} onClick={() => void run(() => window.socialith.deleteWorkspace(workspace.id, locale))}>{t.delete}</Button>
          </div>
        </div>
      )}
      <div className="grid gap-3 border-t pt-4">
        <h3 className="text-label">{t.accounts}</h3>
        {workspace.accounts.length === 0 && !adding && <p className="text-text-secondary">{t.noAccounts}</p>}
        {workspace.accounts.length > 0 && (
          <ul className="divide-y">
            {workspace.accounts.map((account) => (
              <li key={account.id} className="py-3 first:pt-0 last:pb-0">
                <AccountRow workspaceId={workspace.id} account={account} busy={busy} run={run} />
              </li>
            ))}
          </ul>
        )}
        {adding ? <AccountForm busy={busy} onCancel={() => setAdding(false)} onSubmit={(input) =>
          void run(() => window.socialith.saveAccount(workspace.id, null, input)).then((saved) => { if (saved) setAdding(false) })} />
          : <Button variant="secondary" className="justify-self-start" disabled={busy} onClick={() => setAdding(true)}><Plus aria-hidden />{t.addAccount}</Button>}
      </div>
      {error && <p role="alert" className="text-danger">{m.studio.errors[error]}</p>}
    </Card>
  )
}

/** Settings > Workspaces: create, rename and delete workspaces, and name the social accounts each one runs. */
export function WorkspacesPage({ workspaces, workspaceId, loading, onCreate, onChange }: {
  /** Null until loaded; `loading` is shown meanwhile. */
  workspaces: StudioWorkspace[] | null; workspaceId: string; loading: ReactNode
  onCreate: (name: string) => Promise<void>; onChange: (items: StudioWorkspace[]) => void
}) {
  const { m } = useI18n()
  const t = m.workspaces
  const [taken, setTaken] = useState(false)
  // Creating a name that exists returns the existing workspace, which would look like nothing happened here.
  const create = async (name: string) => {
    const exists = Boolean(workspaces?.some((workspace) => workspace.name === name))
    setTaken(exists)
    if (!exists) await onCreate(name)
  }
  return (
    <div className="grid grid-cols-1 gap-5">
      <Card className="grid gap-4">
        <div className="flex items-center gap-1">
          <h1 className="text-section-title">{t.title}</h1>
          <InfoNote about={t.title}><p>{t.intro}</p></InfoNote>
        </div>
        {/* A new key per workspace added: the form empties once its workspace is in the list. */}
        {workspaces ? <WorkspaceForm key={workspaces.length} onCreate={create} /> : loading}
        {taken && <p role="alert" className="text-danger">{m.studio.errors.workspaceNameTaken}</p>}
      </Card>
      {workspaces?.map((workspace) => (
        <WorkspaceCard key={workspace.id} workspace={workspace} active={workspace.id === workspaceId} onChange={onChange} />
      ))}
    </div>
  )
}
