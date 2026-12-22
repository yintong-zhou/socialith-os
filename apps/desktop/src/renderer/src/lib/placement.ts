const gap = 6
const edge = 8

/** Top and left of a fixed floating box: under the anchor, above when it does not fit, always inside the viewport. */
export function placement(
  anchor: { top: number; bottom: number; left: number; width: number },
  box: { width: number; height: number },
  viewport: { width: number; height: number },
  align: 'start' | 'center' = 'center'
): { top: number; left: number } {
  const below = anchor.bottom + gap
  const above = anchor.top - gap - box.height
  const top = below + box.height <= viewport.height - edge ? below
    : above >= edge ? above : Math.max(edge, viewport.height - box.height - edge)
  const wanted = align === 'start' ? anchor.left : anchor.left + (anchor.width - box.width) / 2
  return { top, left: Math.max(edge, Math.min(wanted, viewport.width - box.width - edge)) }
}
