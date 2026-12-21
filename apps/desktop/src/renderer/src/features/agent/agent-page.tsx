import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { controlClass } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { AgentSettings, AgentTurnStatus } from '../../../../shared/agent'
import { MCP_TOOLS, type McpTool } from '../../../../shared/mcp'
import type { StudioWorkspace } from '../../../../shared/studio'
import { ClaudeTerminal } from './claude-terminal'
import { OpenRouterSettings } from './openrouter-settings'

type Outcome = AgentTurnStatus | 'error'
/** One prompt and its streamed reply, kept in memory only (ADR 0003). An empty prompt is a sign-in check. */
type Entry = { id: string; prompt: string; reply: string; outcome?: Outcome }

const problems = new Set<Outcome>([
  'failed', 'timed_out', 'authentication_required', 'configuration_rejected', 'unavailable', 'protocol_error',
  'not_configured', 'busy', 'error'
])

export function AgentPage({ workspace, onOpenMcp }: { workspace?: StudioWorkspace; onOpenMcp: () => void }) {
  const { locale, m } = useI18n()
  const labels = m.agent
  const [settings, setSettings] = useState<AgentSettings | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [prompt, setPrompt] = useState('')
  const [tools, setTools] = useState<McpTool[]>([])
  const [running, setRunning] = useState<string>()
  const [failed, setFailed] = useState(false)
  const runningRef = useRef<string>(undefined)

  useEffect(() => {
    let active = true
    void window.socialith.inspectAgent().then((value) => {
      if (active) setSettings(value)
    }).catch(() => { if (active) setFailed(true) })
    const stop = window.socialith.onAgentText(({ turnId, delta }) => {
      setEntries((list) => list.map((entry) => entry.id === turnId ? { ...entry, reply: entry.reply + delta } : entry))
    })
    return () => {
      active = false
      stop()
      // Leaving the page ends the turn: its text would have nowhere to go.
      if (runningRef.current) void window.socialith.cancelAgentTurn(runningRef.current).catch(() => {})
    }
  }, [])

  async function choose(detected = false): Promise<void> {
    setFailed(false)
    try {
      setSettings(await (detected ? window.socialith.saveDetectedCodexExecutable() : window.socialith.chooseCodexExecutable()))
    } catch {
      setFailed(true)
    }
  }

  async function run(text?: string): Promise<void> {
    if (!workspace) return
    const id = crypto.randomUUID()
    runningRef.current = id
    setRunning(id)
    setEntries((list) => [...list, { id, prompt: text ?? '', reply: '' }])
    let outcome: Outcome
    try {
      outcome = await window.socialith.startAgentTurn(id, { workspaceId: workspace.id, prompt: text, tools: text ? tools : [], locale })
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

  if (!workspace) return <p className="text-text-secondary">{labels.noWorkspace}</p>

  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <header className="grid gap-1">
        <h1 className="text-page-title">{m.nav.agent}</h1>
        <p className="text-text-secondary">{labels.intro}</p>
      </header>

      <Card className="grid gap-4">
        <h2 className="text-base font-semibold">{labels.codex}</h2>
        {failed && <p role="alert" className="text-sm text-danger">{labels.statuses.error}</p>}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid min-w-0 gap-1">
            <span className="text-label">{labels.executable}</span>
            <code className="truncate text-sm text-text-secondary">{settings?.executable ?? labels.notChosen}</code>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={Boolean(running)} onClick={() => void choose()}>{labels.choose}</Button>
            <Button variant="secondary" disabled={Boolean(running) || !settings?.executable} onClick={() => void run()}>
              {labels.check}
            </Button>
          </div>
        </div>
        {settings && !settings.executable && (settings.detected ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 text-sm text-text-secondary">
              {labels.detected} <code className="break-all">{settings.detected}</code>
            </p>
            <Button variant="secondary" disabled={Boolean(running)} onClick={() => void choose(true)}>{labels.useDetected}</Button>
          </div>
        ) : <p className="text-sm text-text-secondary">{labels.notFound}</p>)}
        {settings?.signInCommand && (
          <div className="grid gap-2">
            <p className="text-sm text-text-secondary">{labels.signIn}</p>
            <code className="block rounded-input bg-surface-raised p-3 text-caption break-all select-all">{settings.signInCommand}</code>
          </div>
        )}
      </Card>

      <OpenRouterSettings />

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
                  <span className="text-label text-text-secondary">{entry.prompt ? labels.you : labels.checkEntry}</span>
                  {entry.prompt && <span className="mt-1 block whitespace-pre-wrap">{entry.prompt}</span>}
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
            <fieldset className="mt-2 grid gap-2 sm:grid-cols-2" disabled={Boolean(running)}>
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
            <Button type="submit" loading={Boolean(running)} disabled={Boolean(running) || !settings?.executable || !prompt.trim()}>
              {running ? labels.sending : labels.send}
            </Button>
            {running && <Button variant="secondary" onClick={() => void window.socialith.cancelAgentTurn(running).catch(() => setFailed(true))}>{labels.cancel}</Button>}
          </div>
        </form>
      </Card>

      <ClaudeTerminal workspace={workspace} onOpenMcp={onOpenMcp} />
    </div>
  )
}
