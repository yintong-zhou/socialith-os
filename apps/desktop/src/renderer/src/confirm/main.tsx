import { CircleAlert, ShieldCheck } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ConfirmContent } from '../../../shared/confirm'
import '@/styles/globals.css'

/** The page of the confirmation window (ADR 0008). Every text is rendered as plain text. */
function Confirmation({ title, message, detail, cancel, confirm, danger }: ConfirmContent) {
  const card = useRef<HTMLElement>(null)
  const details = useRef<HTMLPreElement>(null)
  const Icon = danger ? CircleAlert : ShieldCheck

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') window.confirmation.answer(false) }
    document.addEventListener('keydown', onKey)
    // Main sizes the window to the content before showing it, so wait for the fonts.
    void document.fonts.ready.then(() => {
      const hidden = details.current ? details.current.scrollHeight - details.current.clientHeight : 0
      window.confirmation.ready(card.current!.offsetHeight + hidden)
    })
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <main ref={card} role="alertdialog" aria-labelledby="title" aria-describedby="message"
      className="flex max-h-dvh min-h-44 flex-col gap-3 border p-5">
      <header className="flex items-center gap-3 [-webkit-app-region:drag]">
        <Icon aria-hidden className={cn('size-5 shrink-0', danger ? 'text-danger' : 'text-primary')} />
        <h1 id="title" className="text-section-title">{title}</h1>
      </header>
      <p id="message" className="break-words">{message}</p>
      {/* Never cut: tool lists and prices are what the operator consents to. */}
      {detail && (
        <pre ref={details} tabIndex={0}
          className="min-h-0 overflow-auto rounded-input border bg-surface-raised p-3 font-sans text-caption break-words whitespace-pre-wrap">
          {detail}
        </pre>
      )}
      <footer className="mt-auto flex shrink-0 justify-end gap-2 pt-1">
        {/* Focused first, so Enter alone never approves. */}
        <Button variant="secondary" autoFocus onClick={() => window.confirmation.answer(false)}>{cancel}</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={() => window.confirmation.answer(true)}>{confirm}</Button>
      </footer>
    </main>
  )
}

void window.confirmation.read().then((content) => {
  if (!content) return
  document.documentElement.lang = content.locale
  document.documentElement.dataset['theme'] = content.theme
  document.title = content.title
  createRoot(document.getElementById('root')!).render(<Confirmation {...content} />)
})
