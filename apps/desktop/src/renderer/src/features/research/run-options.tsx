import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { useChoiceLabel } from '@/features/agent/model-select'
import { useI18n } from '@/i18n'
import type { SavedChoice } from '../../../../shared/ai-defaults'

/** The expert settings of a Research run, closed. The model stays readable in the summary: it decides who is paid. */
export function RunOptions({ choice, busy, onOpenAgent, children }: {
  choice: SavedChoice | null; busy: boolean; onOpenAgent: () => void; children?: ReactNode
}) {
  const { m } = useI18n()
  const describe = useChoiceLabel()
  return <details className="min-w-0">
    <summary className="cursor-pointer text-sm break-words text-text-secondary">
      <span className="text-label text-text">{m.notes.research.advanced}</span> · {m.strategy.ai.model}: <span className="text-text">{describe(choice)}</span>
    </summary>
    <div className="mt-3 grid justify-items-start gap-3">
      {children}
      <Button variant="secondary" disabled={busy} onClick={onOpenAgent}>{m.competitors.changeModel}</Button>
    </div>
  </details>
}
