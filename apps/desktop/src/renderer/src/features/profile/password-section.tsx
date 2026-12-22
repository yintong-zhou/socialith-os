import { useEffect, useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useI18n } from '@/i18n'
import { APP_PASSWORD_MAX, APP_PASSWORD_MIN } from '../../../../shared/app-lock'
import { PasswordInput } from './password-input'

type Notice = 'created' | 'changed' | 'removed' | 'tooShort' | 'mismatch' | 'missingCurrent' | 'wrong' | 'error' | 'signOutError'
const success: Notice[] = ['created', 'changed', 'removed']

/** Settings › Profile: optional app password. Main stores only a scrypt verifier and checks the current password. */
export function PasswordSection() {
  const { m } = useI18n()
  const t = m.lock
  const id = useId()
  const [hasPassword, setHasPassword] = useState<boolean>()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [action, setAction] = useState<'password' | 'sign-out'>()
  const [notice, setNotice] = useState<Notice>()
  const busy = action !== undefined

  useEffect(() => {
    let active = true
    void window.socialith.appLockStatus().then((status) => {
      if (active) setHasPassword(status.hasPassword)
    }).catch(() => { if (active) setNotice('error') })
    return () => { active = false }
  }, [])

  async function run(operation: () => Promise<Notice>): Promise<void> {
    setAction('password')
    setNotice(undefined)
    try {
      const result = await operation()
      setNotice(result)
      if (success.includes(result)) {
        setHasPassword(result !== 'removed')
        setCurrent('')
        setNext('')
        setConfirm('')
      }
    } catch {
      setNotice('error')
    } finally {
      setAction(undefined)
    }
  }

  function save(event: FormEvent): void {
    event.preventDefault()
    if (hasPassword && !current) return setNotice('missingCurrent')
    if (next.length < APP_PASSWORD_MIN) return setNotice('tooShort')
    if (next !== confirm) return setNotice('mismatch')
    void run(async () => {
      const result = await window.socialith.setAppPassword(hasPassword ? current : null, next)
      return result === 'wrong' ? 'wrong' : hasPassword ? 'changed' : 'created'
    })
  }

  function remove(): void {
    if (!current) return setNotice('missingCurrent')
    void run(async () => await window.socialith.removeAppPassword(current) === 'wrong' ? 'wrong' : 'removed')
  }

  async function signOut(): Promise<void> {
    setAction('sign-out')
    setNotice(undefined)
    try {
      if (await window.socialith.signOut() === 'signed-out') {
        // Discard the signed-in renderer and go through the normal startup gate.
        window.location.reload()
        return
      }
      setHasPassword(false)
      setCurrent('')
      setNext('')
      setConfirm('')
    } catch {
      setNotice('signOutError')
    }
    setAction(undefined)
  }

  const message = notice && (notice === 'tooShort' ? t.tooShort(APP_PASSWORD_MIN) : t[notice])
  const field = (key: 'current' | 'next' | 'confirm', value: string, set: (value: string) => void, autoComplete: string, invalid: boolean) => (
    <div className="grid gap-1">
      <label htmlFor={`${id}-${key}`} className="text-label">{t[key]}</label>
      <PasswordInput id={`${id}-${key}`} fieldLabel={t[key]} autoComplete={autoComplete} value={value} disabled={busy} maxLength={APP_PASSWORD_MAX}
        aria-invalid={invalid || undefined} aria-describedby={key === 'next' ? `${id}-hint` : undefined}
        onChange={(event) => { set(event.target.value); setNotice(undefined) }} />
      {key === 'next' && <p id={`${id}-hint`} className="text-sm text-text-secondary">{t.hint(APP_PASSWORD_MIN)}</p>}
    </div>
  )

  return (
    <Card className="grid gap-4" aria-labelledby={`${id}-title`}>
      <div className="grid gap-1">
        <h2 id={`${id}-title`} className="text-section-title">{t.title}</h2>
        <p className="text-sm text-text-secondary">{t.body}</p>
        {hasPassword !== undefined && <p className="text-sm font-medium">{hasPassword ? t.on : t.off}</p>}
      </div>
      {hasPassword !== undefined && (
        <form className="grid max-w-sm gap-4" onSubmit={save} noValidate>
          {hasPassword && field('current', current, setCurrent, 'current-password', notice === 'missingCurrent' || notice === 'wrong')}
          {field('next', next, setNext, 'new-password', notice === 'tooShort')}
          {field('confirm', confirm, setConfirm, 'new-password', notice === 'mismatch')}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={action === 'password'} disabled={busy}>{action === 'password' ? t.saving : hasPassword ? t.change : t.create}</Button>
            {hasPassword && <Button type="button" variant="secondary" disabled={busy} onClick={remove}>{t.remove}</Button>}
          </div>
        </form>
      )}
      {message && <p role={notice && success.includes(notice) ? 'status' : 'alert'}
        className={notice && success.includes(notice) ? 'text-sm text-text-secondary' : 'text-sm text-danger'}>{message}</p>}
      {hasPassword !== undefined && (
        <div className="border-t border-border pt-4">
          {hasPassword ? (
            <Button variant="secondary" loading={action === 'sign-out'} disabled={busy} onClick={() => void signOut()}>
              {action === 'sign-out' ? t.signingOut : t.signOut}
            </Button>
          ) : <p className="text-sm text-text-secondary">{t.signOutNeedsPassword}</p>}
        </div>
      )}
    </Card>
  )
}
