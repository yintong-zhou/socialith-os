import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { controlClass } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { AgentTurnStatus } from '../../../../shared/agent'
import { MCP_TOOLS, type McpTool } from '../../../../shared/mcp'
import type { StudioWorkspace } from '../../../../shared/studio'

type Outcome = AgentTurnStatus | 'error'
/** One prompt and its streamed reply, kept in memory only (ADR 0003). */
type Entry = { id: string; prompt: string; reply: string; outcome?: Outcome }

const problems = new Set<Outcome>([
  'failed', 'timed_out', 'authentication_required', 'configuration_rejected', 'model_unavailable', 'unavailable', 'protocol_error',
  'not_configured', 'busy', 'error'
])

/**
 * Free-form Codex turns on a workspace, with operator-selected MCP tools (YIN-46).
 * Not mounted: it moved out of Settings and waits for a work section. Setup lives in Settings → AI providers.
 */
export function CodexConversation({ workspace }: { workspace: StudioWorkspace }) {
  const { locale, m } = useI18n()
  const labels = m.agent
  const [entries, setEntries] = useState<Entry[]>([])
  const [prompt, setPrompt] = useState('')
  const [tools, setTools] = useState<McpTool[]>([])
  const [running, setRunning] = useState<string>()
  const runningRef = useRef<string>(undefined)

  useEffect(() => {
    const stop = window.socialith.onAgentText(({ turnId, delta }) => {
      setEntries((list) => list.map((entry) => entry.id === turnId ? { ...entry, reply: entry.reply + delta } : entry))
    })
    return () => {
      stop()
      // Leaving the page ends the turn: its text would have nowhere to go.
      if (runningRef.current) void window.socialith.cancelAgentTurn(runningRef.current).catch(() => {})
    }
  }, [])

  async function run(text: string): Promise<void> {
    const id = crypto.randomUUID()
    runningRef.current = id
    setRunning(id)
    setEntries((list) => [...list, { id, prompt: text, reply: '' }])
    let outcome: Outcome
    try {
      // Main answers not_configured or authentication_required when Settings is incomplete.
      outcome = await window.socialith.startAgentTurn(id, { workspaceId: workspace.id, prompt: text, tools, locale })
    } catch {
      outcome = 'error'
    }
    setEntries((list) => list.map((entry) => entry.id === id ? { ...entry, outcome } : entry))
    runningRef.current = undefined
    setRunning(undefined)
  }

  function submit(event: FormEvent): void {
    event.preventDefault()
    const text = prompt.trim()
    if (!text) return
    setPrompt('')
    void run(text)
  }

  return (
    <Card className="grid gap-4">
      <div className="grid gap-1">
        <h2 className="text-base font-semibold">{labels.conversation}</h2>
        <p className="text-sm text-text-secondary">{labels.fresh(workspace.name)}</p>
      </div>
      {entries.length === 0 ? <p className="text-sm text-text-muted">{labels.empty}</p> : (
        <ol className="grid gap-4" aria-live="polite">
          {entries.map((entry) => (
            <li key={entry.id} className="grid gap-2 border-t pt-4 first:border-t-0 first:pt-0">
              <p className="text-sm">
                <span className="text-label text-text-secondary">{labels.you}</span>
                <span className="mt-1 block whitespace-pre-wrap">{entry.prompt}</span>
              </p>
              {entry.reply && <p className="text-body whitespace-pre-wrap">{entry.reply}</p>}
              {entry.outcome && !(entry.outcome === 'completed' && entry.reply) && (
                <p role={problems.has(entry.outcome) ? 'alert' : 'status'}
                  className={cn('text-sm', problems.has(entry.outcome) ? 'text-danger' : 'text-text-secondary')}>
                  {labels.statuses[entry.outcome]}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}

      <form className="grid gap-3" onSubmit={submit}>
        <label className="grid gap-1 text-label">
          {labels.prompt}
          <textarea className={cn(controlClass, 'h-auto min-h-24 resize-y px-3 py-2 text-body')} value={prompt} maxLength={16_384}
            onChange={(event) => setPrompt(event.target.value)} disabled={Boolean(running)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) event.currentTarget.form?.requestSubmit()
            }} />
        </label>
        <details className="text-sm">
          <summary className="cursor-pointer text-label text-text-secondary">{labels.tools(tools.length)}</summary>
          <p className="mt-2 text-text-secondary">{labels.toolsHint}</p>
          <fieldset className="mt-2 grid gap-2 @md:grid-cols-2" disabled={Boolean(running)}>
            <legend className="sr-only">{m.mcp.tools}</legend>
            {MCP_TOOLS.map((tool) => (
              <label className="flex items-center gap-2" key={tool}>
                <input type="checkbox" className="accent-primary" checked={tools.includes(tool)}
                  onChange={(event) => setTools((list) => event.target.checked ? [...list, tool] : list.filter((item) => item !== tool))} />
                {m.mcp.actions[tool]}
              </label>
            ))}
          </fieldset>
        </details>
        <div className="flex gap-2">
          <Button type="submit" loading={Boolean(running)} disabled={Boolean(running) || !prompt.trim()}>
            {running ? labels.sending : labels.send}
          </Button>
          {running && <Button variant="secondary" onClick={() => void window.socialith.cancelAgentTurn(running).catch(() => {})}>{labels.cancel}</Button>}
        </div>
      </form>
    </Card>
  )
}
