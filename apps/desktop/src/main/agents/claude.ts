import { execFile } from 'node:child_process'
import { z } from 'zod'
import type { AgentAccount, ClaudeSessionRequest, ClaudeStartStatus } from '../../shared/agent'
import type { McpTool } from '../../shared/mcp'
import { errorDetails, logEvent } from '../services/app-log'
import { platformEnv } from './codex'
import { MCP_TOKEN_VARIABLE } from './codex-protocol'

/**
 * Embedded Claude Code terminal (ADR 0005). The user drives the unmodified interactive CLI: main forwards only
 * their keystrokes and never sends prompts, reads credentials or uses `-p`.
 */

/** The part of node-pty's IPty used here. */
export interface Pty {
  onData: (listener: (data: string) => void) => unknown
  onExit: (listener: (event: { exitCode: number }) => void) => unknown
  write: (data: string) => void
  resize: (cols: number, rows: number) => void
  kill: () => void
}

export type ClaudeAuth = 'ready' | 'authentication_required' | 'unavailable'
type Settings = { executable: string; configDir: string }
type Mcp = { url: string; token: string; close: () => Promise<void> }
type Sink = { output: (data: string) => void; exit: (exitCode: number | null) => void }

/**
 * `--restricted` drops the command-running tools and WebFetch and confines file tools to the working directory.
 * `--strict-mcp-config` loads only the SocialithOS server. Manual mode keeps a person answering every permission
 * prompt, even where an organization turns auto mode on. The ANSI theme keeps colors on the palette: xterm.js draws
 * 24-bit colors with inline style attributes, which the renderer CSP blocks. The bearer token stays in the environment.
 */
export function claudeArgs(mcpUrl: string | undefined, resume: boolean, dark: boolean): string[] {
  const args = [
    '--restricted', '--strict-mcp-config', '--permission-mode', 'manual',
    '--settings', JSON.stringify({ theme: dark ? 'dark-ansi' : 'light-ansi' })
  ]
  if (mcpUrl) {
    const server = { type: 'http', url: mcpUrl, headers: { Authorization: 'Bearer ${' + MCP_TOKEN_VARIABLE + '}' } }
    args.push('--mcp-config', JSON.stringify({ mcpServers: { socialith: server } }))
  }
  if (resume) args.push('--continue')
  return args
}

/** The platform allowlist plus the dedicated profile. No ANTHROPIC_* entry can switch the session to API billing. */
export function claudeEnv(configDir: string, token?: string): NodeJS.ProcessEnv {
  return { ...platformEnv(), CLAUDE_CONFIG_DIR: configDir, ...(token ? { [MCP_TOKEN_VARIABLE]: token } : {}) }
}

const authStatus = z.object({ loggedIn: z.boolean(), authMethod: z.string(), apiProvider: z.string(), subscriptionType: z.unknown().optional() })
/** Only a short tier name such as `pro` or `team` leaves this module. Email and organization fields never do. */
const plan = z.string().regex(/^[a-z_]{1,20}$/)

/** Reads `claude auth status --json`. Only a first-party Claude subscription login counts as ready. */
export function parseClaudeAccount(stdout: string): AgentAccount {
  let value: unknown
  try {
    value = JSON.parse(stdout)
  } catch {
    return { status: 'unavailable', plan: null }
  }
  const status = authStatus.safeParse(value)
  if (!status.success) return { status: 'unavailable', plan: null }
  const { loggedIn, authMethod, apiProvider, subscriptionType } = status.data
  return loggedIn && authMethod === 'claude.ai' && apiProvider === 'firstParty'
    ? { status: 'ready', plan: plan.safeParse(subscriptionType).data ?? null }
    : { status: 'authentication_required', plan: null }
}

export const parseClaudeAuth = (stdout: string): ClaudeAuth => parseClaudeAccount(stdout).status

/** Runs the status check with the given environment. It exits 1 when signed out, with JSON on stdout. */
export function readClaudeAccount(executable: string, env: NodeJS.ProcessEnv): Promise<AgentAccount> {
  return new Promise((resolve) => {
    execFile(executable, ['auth', 'status', '--json'],
      { cwd: env['CLAUDE_CONFIG_DIR'], env, shell: false, timeout: 15_000, maxBuffer: 64 * 1024, windowsHide: true },
      (_error, stdout) => resolve(parseClaudeAccount(String(stdout ?? ''))))
  })
}

export const readClaudeAuth = async (executable: string, env: NodeJS.ProcessEnv): Promise<ClaudeAuth> =>
  (await readClaudeAccount(executable, env)).status

interface Dependencies {
  /** The operator's Claude executable and the app's dedicated profile, or null before setup. */
  settings: () => Promise<Settings | null>
  authenticate: (executable: string, env: NodeJS.ProcessEnv) => Promise<ClaudeAuth>
  /** Native confirmation in main. The renderer's tool selection alone never grants access. */
  confirmTools: (request: ClaudeSessionRequest) => Promise<boolean>
  /** Checks the workspace and returns its own working directory. */
  prepareWorkspace: (workspaceId: string) => Promise<string>
  /** A loopback listener for this workspace and one audited grant for exactly these tools. */
  openMcp: (workspaceId: string, tools: McpTool[]) => Promise<Mcp>
  spawn: (executable: string, args: string[], options: { cwd: string; env: NodeJS.ProcessEnv; cols: number; rows: number }) => Promise<Pty>
}

function closeFailed(error: unknown): void {
  console.error('Could not close the Claude MCP listener')
  logEvent({ level: 'warning', source: 'claude', event: 'mcp_close_failed', ...errorDetails(error) })
}

type Session = { id: string; ended: boolean; pty?: Pty }

/** One session at a time. The MCP grant lives exactly as long as the process. */
export function createClaudeTerminal(deps: Dependencies) {
  let active: Session | undefined

  async function start(id: string, request: ClaudeSessionRequest, sink: Sink): Promise<ClaudeStartStatus> {
    if (active) return 'busy'
    const session: Session = { id, ended: false }
    active = session
    let mcp: Mcp | undefined
    let started = false
    try {
      const settings = await deps.settings()
      if (!settings) return 'not_configured'
      const cwd = await deps.prepareWorkspace(request.workspaceId)
      const auth = await deps.authenticate(settings.executable, claudeEnv(settings.configDir))
      if (auth !== 'ready') return auth
      // Ended during the sign-in check: do not ask about tools for a workspace the user left.
      if (session.ended) return 'cancelled'
      if (request.tools.length > 0 && !(await deps.confirmTools(request))) return 'declined'
      if (session.ended) return 'cancelled'
      if (request.tools.length > 0) mcp = await deps.openMcp(request.workspaceId, request.tools)
      if (session.ended) return 'cancelled'
      const pty = await deps.spawn(settings.executable, claudeArgs(mcp?.url, request.resume, request.dark),
        { cwd, env: claudeEnv(settings.configDir, mcp?.token), cols: request.cols, rows: request.rows })
      // end() during the spawn found no process to kill.
      if (session.ended) {
        pty.kill()
        return 'cancelled'
      }
      session.pty = pty
      started = true
      const grant = mcp
      pty.onData((data) => sink.output(data))
      pty.onExit(({ exitCode }) => {
        if (active === session) active = undefined
        void grant?.close().catch(closeFailed)
        sink.exit(exitCode)
      })
      return 'started'
    } catch (error) {
      // The error can hold paths and the loopback URL (SECURITY.md §6, rule 5).
      console.error('Claude Code session failed to start')
      logEvent({ level: 'error', source: 'claude', event: 'claude_session_failed', ...errorDetails(error) })
      return 'unavailable'
    } finally {
      if (!started) {
        if (active === session) active = undefined
        await mcp?.close().catch(closeFailed)
      }
    }
  }

  function current(id: string): Pty | undefined {
    return active?.id === id ? active.pty : undefined
  }

  function end(id: string): void {
    if (active?.id !== id) return
    active.ended = true
    try {
      active.pty?.kill()
    } catch {
      // Already exited: onExit cleans up.
    }
  }

  return {
    start,
    write(id: string, data: string): void {
      current(id)?.write(data)
    },
    resize(id: string, cols: number, rows: number): void {
      try {
        current(id)?.resize(cols, rows)
      } catch {
        // The process may have exited between events.
      }
    },
    end,
    endAll(): void {
      if (active) end(active.id)
    }
  }
}
