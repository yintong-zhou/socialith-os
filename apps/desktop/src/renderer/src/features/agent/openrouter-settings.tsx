import { ExternalLink } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { OpenRouterStatus } from '../../../../shared/ai-provider'

type Message = 'saved' | 'removed' | 'invalid' | 'encryptionUnavailable' | 'error'

/**
 * OpenRouter key (ADR 0006). The key crosses IPC once, renderer to main; main only ever returns whether one is saved.
 * The field is never prefilled and is cleared after every attempt.
 */
export function OpenRouterSettings() {
  const { m } = useI18n()
  const t = m.openRouter
  const [status, setStatus] = useState<OpenRouterStatus>()
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message>()

  useEffect(() => {
    let active = true
    void window.socialith.inspectOpenRouter().then((value) => { if (active) setStatus(value) })
      .catch(() => { if (active) setMessage('error') })
    return () => { active = false }
  }, [])

  async function act(call: () => Promise<Message>) {
    setBusy(true)
    setMessage(undefined)
    try { setMessage(await call()) } catch { setMessage('error') } finally { setBusy(false) }
  }

  function save(event: FormEvent) {
    event.preventDefault()
    const value = key.trim()
    setKey('')
    if (!value) return
    void act(async () => {
      const { saved, ...next } = await window.socialith.setOpenRouterKey(value)
      setStatus(next)
      return saved === 'encryption_unavailable' ? 'encryptionUnavailable' : saved
    })
  }

  const canSave = status?.encryptionAvailable === true
  return (
    <Card className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-card-title">{t.heading}</h2>
        {status && <Badge variant={status.configured ? 'approved' : 'neutral'}>{status.configured ? t.configured : t.notConfigured}</Badge>}
      </div>
      <p className="text-sm text-text-secondary">{t.intro}</p>
      {status && !status.encryptionAvailable && <p className="text-sm text-warning">{t.encryptionUnavailable}</p>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={save}>
        <label className="grid min-w-0 flex-1 basis-44 gap-1 text-label">{t.key}
          <Input type="password" autoComplete="off" spellCheck={false} maxLength={1024} value={key} disabled={!canSave || busy}
            onChange={(event) => setKey(event.target.value)} />
        </label>
        <Button type="submit" disabled={!canSave || busy || !key.trim()} loading={busy}>{busy ? t.saving : t.save}</Button>
        {status?.configured && <Button variant="danger" disabled={busy} onClick={() => void act(async () => {
          setStatus(await window.socialith.clearOpenRouterKey())
          return 'removed'
        })}>{t.remove}</Button>}
      </form>
      <p className="text-caption text-text-secondary">{t.note}</p>
      <Button variant="ghost" className="-ml-2 h-auto min-h-10 justify-self-start px-2 text-left whitespace-normal" onClick={() => {
        void window.socialith.openExternal('https://openrouter.ai/keys').catch(() => setMessage('error'))
      }}><ExternalLink aria-hidden />{t.getKey}</Button>
      <div aria-live="polite" className="empty:absolute">
        {message && <p role={message === 'saved' || message === 'removed' ? 'status' : 'alert'}
          className={cn('text-sm', message === 'saved' || message === 'removed' ? 'text-success' : 'text-danger')}>{t[message]}</p>}
      </div>
    </Card>
  )
}
