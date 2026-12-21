import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { displayNameSchema, PROFILE_DISPLAY_NAME_MAX, type LocalProfile } from '../../../../shared/profile'

type ProfileFormProps = {
  initialName?: string
  submitLabel: string
  savingLabel: string
  /** Shown as a polite status after a successful save. */
  successLabel?: string
  onSubmit: (displayName: string) => Promise<LocalProfile>
  onSaved?: (profile: LocalProfile) => void
  autoFocus?: boolean
}

/** Shared by the mandatory setup page and the Settings > Profile section. Local name only: no credentials. */
export function ProfileForm({ initialName = '', submitLabel, savingLabel, successLabel, onSubmit, onSaved, autoFocus }: ProfileFormProps) {
  const { m } = useI18n()
  const labels = m.profile
  const id = useId()
  const [name, setName] = useState(initialName)
  const [busy, setBusy] = useState(false)
  const [state, setState] = useState<'invalid' | 'error' | 'saved' | undefined>()

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    const parsed = displayNameSchema.safeParse(name)
    if (!parsed.success) {
      setState('invalid')
      return
    }
    setBusy(true)
    setState(undefined)
    try {
      const saved = await onSubmit(parsed.data)
      setName(saved.displayName)
      setState('saved')
      onSaved?.(saved)
    } catch {
      setState('error')
    } finally {
      setBusy(false)
    }
  }

  const message = state === 'invalid' ? labels.invalid(PROFILE_DISPLAY_NAME_MAX) : state === 'error' ? labels.saveError : undefined

  return (
    <form className="grid gap-4" onSubmit={(event) => void submit(event)} noValidate>
      <div className="grid gap-1">
        <label htmlFor={id} className="text-label">{labels.displayName}</label>
        <Input id={id} value={name} autoFocus={autoFocus} autoComplete="name" required disabled={busy}
          maxLength={PROFILE_DISPLAY_NAME_MAX}
          aria-invalid={state === 'invalid' || undefined}
          aria-describedby={`${id}-hint${message ? ` ${id}-message` : ''}`}
          onChange={(event) => { setName(event.target.value); setState(undefined) }} />
        <p id={`${id}-hint`} className="text-sm text-text-secondary">{labels.hint(PROFILE_DISPLAY_NAME_MAX)}</p>
        {message && <p id={`${id}-message`} role="alert" className="text-sm text-danger">{message}</p>}
        {state === 'saved' && successLabel && <p role="status" className="text-sm text-text-secondary">{successLabel}</p>}
      </div>
      <Button type="submit" className="justify-self-start" loading={busy}
        disabled={busy || name.trim().length === 0}>{busy ? savingLabel : submitLabel}</Button>
    </form>
  )
}
