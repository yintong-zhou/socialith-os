import { execFile, spawn } from 'node:child_process'
import { mkdir, mkdtemp, readdir, rmdir, unlink } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { z } from 'zod'
import { mcpTool } from '../mcp/access'
import { startMcpServer } from '../mcp/http'
import { getWorkspace } from '../services/drafts'
import type { Store } from '../storage/store'
import {
  DISABLED_FEATURES, IMAGE_FEATURE, MCP_TOKEN_VARIABLE, runCodexProtocol, type CodexTurnStatus, type ImageTurn, type StructuredTurn
} from './codex-protocol'
import { codexEffort, codexModelId, type CodexModel } from '../../shared/content-fields'
import type { AgentAccount } from '../../shared/agent'
import type { ReportStep } from '../../shared/activity'

const PLATFORM_ENV = new Set([
  'APPDATA', 'HOME', 'LANG', 'LC_ALL', 'LOCALAPPDATA', 'LOGNAME', 'PATH', 'SYSTEMROOT',
  'TEMP', 'TMP', 'TMPDIR', 'USER', 'USERPROFILE', 'WINDIR', 'XDG_RUNTIME_DIR'
])

const settingsSchema = z.object({
  executable: z.string().refine(isAbsolute),
  codexHome: z.string().refine(isAbsolute)
})
type Settings = z.input<typeof settingsSchema>

export const MAX_PROMPT_LENGTH = 16_384

const inputSchema = z.object({
  /** Omitted for a turn of the local profile, which never gets MCP tools. */
  workspaceId: z.string().uuid().optional(),
  prompt: z.string().trim().min(1).max(MAX_PROMPT_LENGTH).optional(),
  images: z.array(z.object({ mime: z.literal('image/jpeg'), base64: z.string().min(1) })).optional(),
  /** Operator-approved MCP tools for this turn. Empty means no MCP listener. */
  mcpTools: z.array(mcpTool).default([]),
  /** Checked against model/list before a thread starts. */
  model: codexModelId.optional(),
  effort: codexEffort.optional(),
  timeoutMs: z.number().int().min(1).max(600_000).default(120_000)
})
type TurnInput = z.input<typeof inputSchema>

interface TurnObserver {
  onText: (delta: string) => void
  signal?: AbortSignal
  structured?: StructuredTurn
  image?: ImageTurn
  onModels?: (models: CodexModel[]) => void
  onStep?: ReportStep
}

const serverArgs = (image: boolean): string[] => [
  'app-server', '--listen', 'stdio://',
  ...DISABLED_FEATURES.flatMap((feature) => [image && feature === IMAGE_FEATURE ? '--enable' : '--disable', feature]),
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

/** Reads `codex login status`. Only a ChatGPT login counts, as the adapter forces `forced_login_method="chatgpt"`. */
export function parseCodexLogin(output: string): AgentAccount {
  if (/Logged in using ChatGPT/i.test(output)) return { status: 'ready', plan: 'chatgpt' }
  if (/Not logged in|Logged in using an API key/i.test(output)) return { status: 'authentication_required', plan: null }
  return { status: 'unavailable', plan: null }
}

/**
 * Checks a profile without a model call. `keyring` matches the dedicated profile's storage; the usual profile keeps
 * its own config. Codex prints the status on stderr.
 */
export function readCodexLogin(executable: string, env: NodeJS.ProcessEnv, keyring: boolean): Promise<AgentAccount> {
  const args = [...(keyring ? ['-c', 'cli_auth_credentials_store="keyring"'] : []), 'login', 'status']
  return new Promise((resolve) => {
    execFile(executable, args, { env, shell: false, timeout: 15_000, maxBuffer: 64 * 1024, windowsHide: true },
      (_error, stdout, stderr) => resolve(parseCodexLogin(String(stdout ?? '') + String(stderr ?? ''))))
  })
}

/**
 * Codex keeps a copy of every image, also of a turn that was cancelled. Its folder has the name of the thread, which belongs to this
 * turn alone: the path is built here, never taken from what Codex reports, and anything unexpected in it stays.
 */
async function removeSavedImages(codexHome: string, threadId: string): Promise<void> {
  if (!/^[\w-]+$/.test(threadId)) return
  const folder = join(codexHome, 'generated_images', threadId)
  for (const file of await readdir(folder, { withFileTypes: true })) {
    if (file.isFile() && file.name.endsWith('.png')) await unlink(join(folder, file.name))
  }
  await rmdir(folder)
}

/** Main-process entry point. The caller supplies the authorized workspace, if the turn has one, and requests each turn. */
export async function runWorkspaceCodexTurn(
  store: Store,
  settings: Settings,
  input: TurnInput,
  { onText, signal, structured, image, onModels, onStep }: TurnObserver
): Promise<CodexTurnStatus> {
  const { executable, codexHome } = settingsSchema.parse(settings)
  const { workspaceId, prompt, images, mcpTools, model, effort, timeoutMs } = inputSchema.parse(input)
  const workspace = workspaceId === undefined ? null : getWorkspace(store, workspaceId)
  if (mcpTools.length && (structured || image || !workspace)) return 'configuration_rejected'
  if (signal?.aborted) return 'cancelled'

  await mkdir(codexHome, { recursive: true })
  if (signal?.aborted) return 'cancelled'
  const cwd = await mkdtemp(join(codexHome, 'turn-'))
  let mcp: Awaited<ReturnType<typeof startMcpServer>> | undefined
  let mcpUrl: string | undefined
  let threadId: string | undefined
  try {
    if (signal?.aborted) return 'cancelled'
    const args = [...serverArgs(image !== undefined), '-c', structured?.webSearch ? 'web_search="cached"' : 'web_search="disabled"']
    const env: NodeJS.ProcessEnv = { ...platformEnv(), CODEX_HOME: codexHome }
    if (workspace && mcpTools.length > 0) {
      mcp = await startMcpServer({ store, workspaceId: workspace.id, port: 0 })
      if (signal?.aborted) return 'cancelled'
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
    return await runCodexProtocol(child, {
      cwd, mcpUrl, prompt, images, signal, timeoutMs, onText, structured, image, onThread: (id) => { threadId = id }, model, effort, onModels, onStep
    })
  } finally {
    try {
      await mcp?.close()
    } finally {
      // This directory belongs to this turn. Never recurse into unexpected contents.
      await rmdir(cwd).catch(() => {})
      if (image && threadId) await removeSavedImages(codexHome, threadId).catch(() => {})
    }
  }
}
