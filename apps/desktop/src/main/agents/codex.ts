import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, rmdir } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { z } from 'zod'
import { mcpTool } from '../mcp/access'
import { startMcpServer } from '../mcp/http'
import { getWorkspace } from '../services/drafts'
import type { Store } from '../storage/store'
import { DISABLED_FEATURES, MCP_TOKEN_VARIABLE, runCodexProtocol, type CodexTurnStatus, type ResearchObserver } from './codex-protocol'

const PLATFORM_ENV = new Set([
  'APPDATA', 'HOME', 'LANG', 'LC_ALL', 'LOCALAPPDATA', 'LOGNAME', 'PATH', 'SYSTEMROOT',
  'TEMP', 'TMP', 'TMPDIR', 'USER', 'USERPROFILE', 'WINDIR', 'XDG_RUNTIME_DIR'
])

const settingsSchema = z.object({
  executable: z.string().refine(isAbsolute),
  codexHome: z.string().refine(isAbsolute)
})
type Settings = z.input<typeof settingsSchema>

const inputSchema = z.object({
  workspaceId: z.string().uuid(),
  prompt: z.string().trim().min(1).max(16_384).optional(),
  /** Operator-approved MCP tools for this turn. Empty means no MCP listener. */
  mcpTools: z.array(mcpTool).default([]),
  timeoutMs: z.number().int().min(1).max(600_000).default(120_000)
})
type TurnInput = z.input<typeof inputSchema>

interface TurnObserver {
  onText: (delta: string) => void
  signal?: AbortSignal
  research?: ResearchObserver
}

const serverArgs = [
  'app-server', '--listen', 'stdio://',
  ...DISABLED_FEATURES.flatMap((feature) => ['--disable', feature]),
  '-c', 'agents.enabled=false',
  '-c', 'skills.include_instructions=false',
  '-c', 'shell_environment_policy.inherit="none"',
  '-c', 'forced_login_method="chatgpt"',
  '-c', 'cli_auth_credentials_store="keyring"',
  '-c', 'model_provider="openai"',
  '-c', 'history.persistence="none"'
]

/** Only the platform entries a CLI needs. Provider keys such as ANTHROPIC_API_KEY or OPENAI_API_KEY never pass. */
export function platformEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => PLATFORM_ENV.has(key.toUpperCase())))
}

/** Main-process entry point. The caller supplies the authorized workspace and requests each turn. */
export async function runWorkspaceCodexTurn(
  store: Store,
  settings: Settings,
  input: TurnInput,
  { onText, signal, research }: TurnObserver
): Promise<CodexTurnStatus> {
  const { executable, codexHome } = settingsSchema.parse(settings)
  const { workspaceId, prompt, mcpTools, timeoutMs } = inputSchema.parse(input)
  const workspace = getWorkspace(store, workspaceId)
  if (research && mcpTools.length) return 'configuration_rejected'
  if (signal?.aborted) return 'cancelled'

  await mkdir(codexHome, { recursive: true })
  const cwd = await mkdtemp(join(codexHome, 'turn-'))
  let mcp: Awaited<ReturnType<typeof startMcpServer>> | undefined
  let mcpUrl: string | undefined
  try {
    const args = [...serverArgs, '-c', research ? 'web_search="cached"' : 'web_search="disabled"']
    const env: NodeJS.ProcessEnv = { ...platformEnv(), CODEX_HOME: codexHome }
    if (mcpTools.length > 0) {
      mcp = await startMcpServer({ store, workspaceId: workspace.id, port: 0 })
      mcpUrl = 'http://127.0.0.1:' + mcp.port + '/mcp'
      // A per-turn client grant gives this turn its own audited actor ID.
      env[MCP_TOKEN_VARIABLE] = mcp.grant(mcpTools).token
      args.push(
        '-c', 'mcp_servers.socialith.url=' + JSON.stringify(mcpUrl),
        '-c', 'mcp_servers.socialith.bearer_token_env_var="' + MCP_TOKEN_VARIABLE + '"',
        '-c', 'mcp_servers.socialith.required=true'
      )
    }
    if (signal?.aborted) return 'cancelled'
    const child = spawn(executable, args, { cwd, env, shell: false, windowsHide: true })
    return await runCodexProtocol(child, { cwd, mcpUrl, prompt, signal, timeoutMs, onText, research })
  } finally {
    try {
      await mcp?.close()
    } finally {
      // This directory belongs to this turn. Never recurse into unexpected contents.
      await rmdir(cwd).catch(() => {})
    }
  }
}
