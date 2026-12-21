import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { dialog, type BrowserWindow, type IpcMain } from 'electron'
import { z } from 'zod'
import type { AgentSettings, AgentText, AgentTurnRequest } from '../shared/agent'
import { IPC } from '../shared/ipc'
import { MCP_TOOLS } from '../shared/mcp'
import { runWorkspaceCodexTurn } from './agents/codex'
import { createAgentSessions } from './agents/sessions'
import { createHandler } from './ipc'
import { mcpTool } from './mcp/access'
import { getWorkspace } from './services/drafts'
import type { Store } from './storage/store'

const savedSettings = z.object({ executable: z.string().refine(isAbsolute) })

/** startAgentTurn arguments: the renderer's turn ID and the request. */
export const turnArgs = z.tuple([
  z.uuid(),
  z.strictObject({
    workspaceId: z.uuid(),
    prompt: z.string().trim().min(1).max(16_384).optional(),
    tools: z.array(mcpTool).max(MCP_TOOLS.length).refine((tools) => new Set(tools).size === tools.length),
    locale: z.enum(['en', 'it'])
  })
])

const confirmation = {
  en: {
    title: 'Allow Codex tools',
    message: (workspace: string) => 'Allow Codex to use these tools in ' + workspace + ' for this message?',
    allow: 'Allow',
    cancel: 'Cancel'
  },
  it: {
    title: 'Consenti strumenti a Codex',
    message: (workspace: string) => 'Consentire a Codex di usare questi strumenti in ' + workspace + ' per questo messaggio?',
    allow: 'Consenti',
    cancel: 'Annulla'
  }
}

/** PowerShell treats typographic single quotes as delimiters too. */
const quote = (value: string): string => "'" + value.replace(/['\u2018-\u201b]/g, (mark) => mark + mark) + "'"

/** Signs in the dedicated profile with keyring storage, as the adapter expects (docs/AGENT_RUNTIME.md). */
export function signInCommand(executable: string, codexHome: string): string {
  return '$env:CODEX_HOME = ' + quote(codexHome) + '; & ' + quote(executable) + ' -c cli_auth_credentials_store=keyring login'
}

export function registerAgent(
  ipc: IpcMain, origins: readonly string[], store: Store, window: () => BrowserWindow | null, dataDir: string
): void {
  const file = join(dataDir, 'agent-settings.json')
  const codexHome = join(dataDir, 'codex-home')

  async function executable(): Promise<string | null> {
    try {
      const parsed = savedSettings.safeParse(JSON.parse(await readFile(file, 'utf8')))
      return parsed.success ? parsed.data.executable : null
    } catch {
      return null
    }
  }

  async function inspect(): Promise<AgentSettings> {
    const path = await executable()
    if (!path) return { executable: null, signInCommand: null }
    // Codex refuses a CODEX_HOME that does not exist, so the sign-in command needs it first.
    await mkdir(codexHome, { recursive: true })
    return { executable: path, signInCommand: signInCommand(path, codexHome) }
  }

  async function confirmTools({ workspaceId, tools, locale }: AgentTurnRequest): Promise<boolean> {
    const owner = window()
    if (!owner) return false
    const labels = confirmation[locale]
    const result = await dialog.showMessageBox(owner, {
      type: 'question',
      title: labels.title,
      message: labels.message(getWorkspace(store, workspaceId).name),
      detail: tools.join('\n'),
      buttons: [labels.cancel, labels.allow],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    })
    return result.response === 1
  }

  const sessions = createAgentSessions({
    settings: async () => {
      const path = await executable()
      return path ? { executable: path, codexHome } : null
    },
    confirmTools,
    runTurn: (settings, input, observer) => runWorkspaceCodexTurn(store, settings, input, observer)
  })

  ipc.handle(IPC.inspectAgent, createHandler(origins, z.tuple([]), inspect))

  // The path comes from a native dialog in main, never from the renderer.
  ipc.handle(IPC.chooseCodexExecutable, createHandler(origins, z.tuple([]), async () => {
    const owner = window()
    if (!owner) return inspect()
    const result = await dialog.showOpenDialog(owner, {
      properties: ['openFile'],
      filters: process.platform === 'win32' ? [{ name: 'Codex', extensions: ['exe'] }] : []
    })
    const path = result.filePaths[0]
    if (!result.canceled && path && (await stat(path)).isFile()) {
      await writeFile(file, JSON.stringify({ executable: path }), 'utf8')
    }
    return inspect()
  }))

  // Streams text to the page that started the turn. Closing that page cancels the turn.
  ipc.handle(IPC.startAgentTurn, (event, ...input) => createHandler(origins, turnArgs, async (turnId, request) => {
    const sender = event.sender
    const cancel = () => sessions.cancel(turnId)
    sender.once('destroyed', cancel)
    try {
      return await sessions.start(turnId, request, (delta) => {
        if (!sender.isDestroyed()) sender.send(IPC.agentText, { turnId, delta } satisfies AgentText)
      })
    } finally {
      if (!sender.isDestroyed()) sender.removeListener('destroyed', cancel)
    }
  })(event, ...input))

  ipc.handle(IPC.cancelAgentTurn, createHandler(origins, z.tuple([z.uuid()]), (turnId) => sessions.cancel(turnId)))
}
