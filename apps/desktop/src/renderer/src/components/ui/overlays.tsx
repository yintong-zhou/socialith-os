import { useEffect } from 'react'
import { useI18n } from '@/i18n'
import { place } from '@/lib/place'
import { validationText } from '@/lib/validation'

const tooltipDelay = 400

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

/** A top-layer box next to its anchor. Inside a modal dialog it must be a child of it, or it is inert. */
function showBox(anchor: Element, role: 'tooltip' | 'alert', text: string): HTMLDivElement {
  const box = document.createElement('div')
  box.popover = 'manual'
  box.id = `bubble-${role}`
  box.setAttribute('role', role)
  box.className = 'bubble'
  box.textContent = text
  ;(anchor.closest('dialog') ?? document.body).append(box)
  box.showPopover()
  place(box, anchor)
  return box
}

const isField = (target: EventTarget | null): target is Field =>
  target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement

/** The label is already on screen in full: a tooltip would only repeat it and cover the next row. */
const isReadable = (anchor: Element, label: string): boolean => [anchor, ...anchor.querySelectorAll('*')].some((node) =>
  !node.children.length && node.textContent === label && node.clientWidth > 1 && node.scrollWidth <= node.clientWidth)

/**
 * App-styled replacements for the two bubbles Chromium draws by itself: `title` tooltips (use `data-tooltip`)
 * and form validation messages. Mounted once, listens on the document.
 */
export function Overlays(): null {
  const { m } = useI18n()
  const text = m.controls.validation

  useEffect(() => {
    let tip: { anchor: Element; timer: number; box?: HTMLDivElement } | undefined
    let error: { field: Field; box: HTMLDivElement; describedBy: string | null } | undefined
    let submitting = false

    function hideTip(): void {
      clearTimeout(tip?.timer)
      tip?.box?.remove()
      tip = undefined
    }
    function hideError(): void {
      if (!error) return
      const { field, box, describedBy } = error
      box.remove()
      if (describedBy === null) field.removeAttribute('aria-describedby')
      else field.setAttribute('aria-describedby', describedBy)
      error = undefined
    }
    function showTip(target: EventTarget | null, delay: number): void {
      const anchor = target instanceof Element ? target.closest('[data-tooltip]') : null
      if (anchor && tip?.anchor === anchor) return
      hideTip()
      if (!anchor) return
      tip = { anchor, timer: window.setTimeout(() => {
        const label = anchor.getAttribute('data-tooltip')
        if (tip && label && anchor.isConnected && !isReadable(anchor, label)) tip.box = showBox(anchor, 'tooltip', label)
      }, delay) }
    }

    const listeners: [string, (event: Event) => void][] = [
      ['pointerover', (event) => showTip(event.target, tooltipDelay)],
      ['focusin', (event) => {
        if (event.target instanceof Element && event.target.matches(':focus-visible')) showTip(event.target, 0)
      }],
      ['focusout', (event) => { hideTip(); if (event.target === error?.field) hideError() }],
      ['pointerdown', () => { hideTip(); hideError() }],
      ['keydown', (event) => { hideTip(); if ((event as KeyboardEvent).key === 'Escape') hideError() }],
      ['input', (event) => { if (event.target === error?.field) hideError() }],
      ['change', (event) => { if (event.target === error?.field) hideError() }],
      ['scroll', () => {
        if (tip?.box) place(tip.box, tip.anchor)
        if (error) place(error.box, error.field)
      }],
      ['invalid', (event) => {
        const field = event.target
        if (!isField(field)) return
        event.preventDefault()
        // One submit fires `invalid` on every failing field: explain the first only.
        if (submitting) return
        submitting = true
        // A task, not a microtask: microtasks run between the `invalid` events of a real click.
        setTimeout(() => { submitting = false })
        hideTip()
        hideError()
        field.focus()
        const box = showBox(field, 'alert', validationText(text, field))
        box.classList.add('bubble-error')
        const describedBy = field.getAttribute('aria-describedby')
        field.setAttribute('aria-describedby', describedBy ? `${describedBy} ${box.id}` : box.id)
        error = { field, box, describedBy }
      }]
    ]
    // Capture: `invalid`, `scroll` and focus events do not bubble.
    for (const [type, listener] of listeners) document.addEventListener(type, listener, true)
    return () => {
      for (const [type, listener] of listeners) document.removeEventListener(type, listener, true)
      hideTip()
      hideError()
    }
  }, [text])

  return null
}
