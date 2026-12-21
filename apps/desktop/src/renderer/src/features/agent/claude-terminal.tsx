import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { ClaudeSettings, ClaudeStartStatus } from '../../../../shared/agent'
import { MCP_TOOLS, type McpTool } from '../../../../shared/mcp'
import type { StudioWorkspace } from '../../../../shared/studio'

type Status = ClaudeStartStatus | 'starting' | 'ended' | 'error'
const problems = new Set<Status>(['not_configured', 'authentication_required', 'declined', 'busy', 'unavailable', 'error'])

/**
 * xterm.js writes its layout and theme rules into <style> elements, which the production CSP (style-src 'self',
 * SECURITY T1) blocks. Mirror them into constructed stylesheets, which CSP does not govern, instead of allowing
 * inline styles for the whole renderer.
 */
function mirrorStyles(container: HTMLElement): () => void {
  const sheets = new Map<HTMLStyleElement, CSSStyleSheet>()
  const sync = (): void => {
    for (const style of container.querySelectorAll('style')) {
      let sheet = sheets.get(style)
      if (!sheet) {
        sheet = new CSSStyleSheet()
        sheets.set(style, sheet)
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
      }
      sheet.replaceSync(style.textContent ?? '')
    }
  }
  const observer = new MutationObserver(sync)
  observer.observe(container, { childList: true, subtree: true, characterData: true })
  return () => {
    observer.disconnect()
    const owned = new Set(sheets.values())
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => !owned.has(sheet))
  }
}

function theme(): { background: string; foreground: string; cursor: string; selectionBackground: string } {
  const css = getComputedStyle(document.documentElement)
  const token = (name: string) => css.getPropertyValue(name).trim()
  return {
    background: token('--surface-raised'),
    foreground: token('--text'),
    cursor: token('--primary'),
    selectionBackground: token('--primary-soft')
  }
}

/** The embedded Claude Code terminal (ADR 0005). The user types every message; nothing here is stored. */
export function ClaudeTerminal({ workspace, onOpenMcp }: { workspace: StudioWorkspace; onOpenMcp: () => void }) {
  const { locale, m } = useI18n()
  const labels = m.agent
  const [settings, setSettings] = useState<ClaudeSettings | null>(null)
  const [tools, setTools] = useState<McpTool[]>([])
  const [status, setStatus] = useState<Status>()
  const [session, setSession] = useState<string>()
  const container = useRef<HTMLDivElement>(null)
  const terminal = useRef<{ term: Terminal; dispose: () => void }>(undefined)
  const sessionRef = useRef<string>(undefined)

  useEffect(() => {
    let active = true
    void window.socialith.inspectClaude().then((value) => {
      if (active) setSettings(value)
    }).catch(() => { if (active) setStatus('error') })
    const stop = window.socialith.onClaudeEvent((event) => {
      if (event.sessionId !== sessionRef.current) return
      if ('data' in event) terminal.current?.term.write(event.data)
      else {
        sessionRef.current = undefined
        setSession(undefined)
        setStatus('ended')
      }
    })
    return () => {
      active = false
      stop()
      // Leaving the page or switching workspace ends the session.
      if (sessionRef.current) void window.socialith.endClaudeSession(sessionRef.current).catch(() => {})
      terminal.current?.dispose()
    }
  }, [])

  async function choose(detected = false): Promise<void> {
    try {
      setSettings(await (detected ? window.socialith.saveDetectedClaudeExecutable() : window.socialith.chooseClaudeExecutable()))
    } catch {
      setStatus('error')
    }
  }

  function openTerminal(): Terminal {
    terminal.current?.dispose()
    const element = container.current!
    const unmirror = mirrorStyles(element)
    const term = new Terminal({
      cursorBlink: false,
      fontFamily: '"Geist Mono", ui-monospace, monospace',
      fontSize: 13,
      scrollback: 5000,
      theme: theme()
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(element)
    fit.fit()
    const input = term.onData((data) => {
      if (sessionRef.current) void window.socialith.writeClaudeSession(sessionRef.current, data).catch(() => {})
    })
    const resize = term.onResize(({ cols, rows }) => {
      if (sessionRef.current) void window.socialith.resizeClaudeSession(sessionRef.current, cols, rows).catch(() => {})
    })
    const observer = new ResizeObserver(() => fit.fit())
    observer.observe(element)
    terminal.current = {
      term,
      dispose: () => {
        observer.disconnect()
        input.dispose()
        resize.dispose()
        term.dispose()
        unmirror()
      }
    }
    return term
  }

  async function start(resume: boolean): Promise<void> {
    const id = crypto.randomUUID()
    // Show the container before xterm measures it.
    flushSync(() => setStatus('starting'))
    const term = openTerminal()
    sessionRef.current = id
    setSession(id)
    let result: Status
    try {
      result = await window.socialith.startClaudeSession(id, {
        workspaceId: workspace.id, tools, resume, dark: document.documentElement.dataset['theme'] === 'dark', cols: term.cols, rows: term.rows, locale
      })
    } catch {
      result = 'error'
    }
    if (result === 'started') {
      // The process exited before the start call returned.
      if (sessionRef.current === id) term.focus()
      else return
    } else if (sessionRef.current === id) {
      sessionRef.current = undefined
      setSession(undefined)
    }
    setStatus((current) => current === 'ended' ? current : result)
  }

  function end(): void {
    if (session) void window.socialith.endClaudeSession(session).catch(() => setStatus('error'))
  }

  if (settings && !settings.available) {
    return (
      <Card className="grid gap-3">
        <h2 className="text-base font-semibold">{labels.claude}</h2>
        <p className="text-sm text-text-secondary">{labels.claudeBody}</p>
        <Button variant="secondary" className="justify-self-start" onClick={onOpenMcp}>{labels.openMcp}</Button>
      </Card>
    )
  }

  const busy = status === 'starting' || Boolean(session)
  return (
    <Card className="grid gap-4">
      <div className="grid gap-1">
        <h2 className="text-base font-semibold">{labels.claude}</h2>
        <p className="text-sm text-text-secondary">{labels.claudeIntro}</p>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <span className="text-label">{labels.claudeExecutable}</span>
          <code className="truncate text-sm text-text-secondary">{settings?.executable ?? labels.notChosen}</code>
        </div>
        <Button variant="secondary" disabled={busy} onClick={() => void choose()}>{labels.choose}</Button>
      </div>
      {settings && !settings.executable && (settings.detected ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 text-sm text-text-secondary">
            {labels.detected} <code className="break-all">{settings.detected}</code>
          </p>
          <Button variant="secondary" disabled={busy} onClick={() => void choose(true)}>{labels.useDetected}</Button>
        </div>
      ) : <p className="text-sm text-text-secondary">{labels.notFound}</p>)}
      {settings?.signInCommand && (
        <div className="grid gap-2">
          <p className="text-sm text-text-secondary">{labels.claudeSignIn}</p>
          <code className="block rounded-input bg-surface-raised p-3 text-caption break-all select-all">{settings.signInCommand}</code>
        </div>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-label text-text-secondary">{labels.tools(tools.length)}</summary>
        <p className="mt-2 text-text-secondary">{labels.claudeToolsHint}</p>
        <fieldset className="mt-2 grid gap-2 sm:grid-cols-2" disabled={busy}>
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
      <div className="flex flex-wrap gap-2">
        {session ? <Button variant="secondary" onClick={end}>{labels.claudeEnd}</Button> : <>
          <Button loading={status === 'starting'} disabled={busy || !settings?.executable} onClick={() => void start(false)}>
            {labels.claudeStart}
          </Button>
          <Button variant="secondary" disabled={busy || !settings?.executable} onClick={() => void start(true)}>
            {labels.claudeResume}
          </Button>
        </>}
      </div>
      {status && status !== 'started' && status !== 'starting' && (
        <p role={problems.has(status) ? 'alert' : 'status'}
          className={cn('text-sm', problems.has(status) ? 'text-danger' : 'text-text-secondary')}>
          {labels.claudeStatuses[status]}
        </p>
      )}
      <p className="text-caption text-text-muted">{labels.claudeTrust}</p>
      <div ref={container} role="group" aria-label={labels.claudeTerminal(workspace.name)}
        className={cn('h-[28rem] overflow-hidden rounded-input bg-surface-raised p-2', !status && 'hidden')} />
    </Card>
  )
}
