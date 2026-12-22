import { useId, useState, type FormEvent } from 'react'
import { Logo } from '@/components/brand/logo'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useI18n } from '@/i18n'
import { APP_PASSWORD_MAX } from '../../../../shared/app-lock'
import { PasswordInput } from './password-input'

/** Rendered instead of the app while main reports the app locked. Main refuses every other call until it unlocks. */
export function UnlockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const { m } = useI18n()
  const t = m.lock
  const id = useId()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'unlockWrong' | 'unlockError'>()

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      if (await window.socialith.unlockApp(password) === 'unlocked') return onUnlocked()
      setPassword('')
      setError('unlockWrong')
    } catch {
      setPassword('')
      setError('unlockError')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-8">
      <Card className="grid w-full max-w-md gap-5" aria-labelledby={`${id}-title`}>
        <Logo />
        <div className="grid gap-2">
          <h1 id={`${id}-title`} className="text-page-title">{t.unlockTitle}</h1>
          <p className="text-sm text-text-secondary">{t.unlockBody}</p>
        </div>
        <form className="grid gap-4" onSubmit={(event) => void submit(event)} noValidate>
          <div className="grid gap-1">
            <label htmlFor={id} className="text-label">{t.password}</label>
            <PasswordInput id={id} autoFocus autoComplete="current-password" value={password} disabled={busy}
              maxLength={APP_PASSWORD_MAX} aria-invalid={error === 'unlockWrong' || undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              onChange={(event) => { setPassword(event.target.value); setError(undefined) }} />
            {error && <p id={`${id}-error`} role="alert" className="text-sm text-danger">{t[error]}</p>}
          </div>
          <Button type="submit" className="justify-self-start" loading={busy} disabled={busy || !password}>
            {busy ? t.unlocking : t.unlock}
          </Button>
        </form>
        <details className="text-sm text-text-secondary">
          <summary className="cursor-pointer text-text">{t.recoveryTitle}</summary>
          <p className="mt-2">{t.recoveryBody}</p>
        </details>
      </Card>
    </main>
  )
}
