import { placement } from './placement'

/** Moves an open popover next to its anchor. Set through the CSSOM, which the CSP allows. */
export function place(box: HTMLElement, anchor: Element, align?: 'start' | 'center'): void {
  const { top, left } = placement(anchor.getBoundingClientRect(), { width: box.offsetWidth, height: box.offsetHeight },
    { width: window.innerWidth, height: window.innerHeight }, align)
  box.style.top = `${top}px`
  box.style.left = `${left}px`
}
