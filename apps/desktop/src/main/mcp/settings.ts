import { desc, eq } from 'drizzle-orm'
import { clipboard, type BrowserWindow } from 'electron'
import { z } from 'zod'
import { confirmInApp } from '../confirm'
import { IPC } from '../../shared/ipc'
import type { McpAuditEvent, McpSettings, McpTool } from '../../shared/mcp'
import { createHandler, failedAs, type IpcHandlers } from '../ipc'
import { errorDetails, logEvent } from '../services/app-log'
import { draftCaptions, ensureWorkspace, getWorkspace } from '../services/drafts'
import { listWorkspaces } from '../services/workspaces'
import { agentAuditEvents } from '../storage/schema'
import type { Store } from '../storage/store'
import { mcpTool } from './access'
import { DEFAULT_MCP_PORT, McpStartupError, readMcpConfig, startMcpServer } from './http'

type Listener = {
  server: Awaited<ReturnType<typeof startMcpServer>>
  workspaceId: string
  environmentToken: boolean
  connection: Store['client']
}

const confirmation = {
  en: {
    title: 'Grant MCP access',
    message: (workspace: string) => 'Allow a local MCP client to use these tools in ' + workspace + '?',
    grant: 'Copy access token',
    cancel: 'Cancel'
  },
  it: {
    title: 'Concedi accesso MCP',
    message: (workspace: string) => 'Consentire a un client MCP locale di usare questi strumenti in ' + workspace + '?',
    grant: 'Copia token di accesso',
    cancel: 'Annulla'
  }
}

const CLIPBOARD_LIFETIME_MS = 60_000

/**
 * Clears the clipboard after `delay` if it still holds `secret`, so a copied MCP token does not linger there.
 * Copies already saved by Windows clipboard history (Win+V) or cloud sync are outside the app's reach.
 */
export function clearClipboardLater(
  board: { readText(): Promise<string>; clear(): void }, secret: string, delay = CLIPBOARD_LIFETIME_MS
): void {
  setTimeout(() => {
    void board.readText().then((text) => {
      if (text === secret) board.clear()
    }).catch((error: unknown) => {
      console.warn('Could not clear the MCP token from the clipboard')
      logEvent({ level: 'warning', source: 'mcp', event: 'mcp_clipboard_clear_failed', ...errorDetails(error) })
    })
  }, delay)
}

export function createMcpSettings(store: Store) {
  let current: Listener | undefined
  let transitions: Promise<unknown> = Promise.resolve()
  let shuttingDown = false

  function inspect(): McpSettings {
    const active = current?.connection === store.client ? current : undefined
    return {
      workspaces: listWorkspaces(store),
      listener: active ? {
        workspaceId: active.workspaceId,
        port: active.server.port,
        clients: active.server.clients(),
        environmentToken: active.environmentToken
      } : null
    }
  }

  async function stop(): Promise<void> {
    const listener = current
    current = undefined
    await listener?.server.close()
  }

  function changeListener(workspaceId: string | null, env?: NonNullable<ReturnType<typeof readMcpConfig>>) {
    const change = transitions.then(async () => {
      if (workspaceId === null) {
        await stop()
      } else if (!shuttingDown && (current?.workspaceId !== workspaceId || current.connection !== store.client)) {
        getWorkspace(store, workspaceId)
        await stop()
        const connection = store.client
        const server = await startMcpServer({ store, workspaceId, port: DEFAULT_MCP_PORT, ...env })
        current = { server, workspaceId, environmentToken: env !== undefined, connection }
      }
      return inspect()
    })
    transitions = change.catch(() => {})
    return change
  }

  /** Stops the listener if it serves this workspace. Called before the workspace is deleted. */
  function release(workspaceId: string): Promise<void> {
    const change = transitions.then(async () => { if (current?.workspaceId === workspaceId) await stop() })
    transitions = change.catch(() => {})
    return change
  }

  function listenerFor(workspaceId: string): Listener {
    if (shuttingDown || !current || current.workspaceId !== workspaceId || current.connection !== store.client) {
      throw new McpStartupError('MCP listener is unavailable for this workspace')
    }
    return current
  }

  async function grant(window: BrowserWindow, workspaceId: string, tools: McpTool[], locale: 'en' | 'it') {
    const listener = listenerFor(workspaceId)
    const workspace = getWorkspace(store, workspaceId)
    const labels = confirmation[locale]
    const allowed = await confirmInApp(window, {
      title: labels.title,
      message: labels.message(workspace.name),
      detail: tools.join('\n'),
      cancel: labels.cancel,
      confirm: labels.grant,
      locale
    })
    if (!allowed || listener !== listenerFor(workspaceId)) return false
    const access = listener.server.grant(tools)
    try {
      // Electron's clipboard API is asynchronous: await it, so a failed copy revokes the grant.
      await clipboard.writeText(access.token)
      clearClipboardLater(clipboard, access.token)
    } catch (error) {
      listener.server.revoke(access.client.id)
      throw error
    }
    return true
  }

  function audit(workspaceId: string): McpAuditEvent[] {
    getWorkspace(store, workspaceId)
    const { id, actorType, actorId, operation, outcome, targetId, createdAt } = agentAuditEvents
    const events = store.db.select({ id, actorType, actorId, operation, outcome, targetId, createdAt }).from(agentAuditEvents)
      .where(eq(agentAuditEvents.workspaceId, workspaceId)).orderBy(desc(createdAt), desc(id)).limit(50).all()
    const captions = draftCaptions(store, workspaceId, events.flatMap(({ targetId }) => targetId ?? []))
    return events.map(({ targetId, ...event }) => ({ ...event, draftCaption: captions.get(targetId ?? '') ?? null }))
  }

  return {
    inspect,
    changeListener,
    release,
    grant,
    audit,
    revoke: (workspaceId: string, clientId: string) => listenerFor(workspaceId).server.revoke(clientId),
    createWorkspace: (name: string) => { ensureWorkspace(store, name); return inspect() },
    async startFromEnvironment() {
      const config = readMcpConfig(process.env)
      if (config) await changeListener(ensureWorkspace(store, config.workspaceName).id, config)
    },
    shutdown() {
      shuttingDown = true
      return changeListener(null)
    }
  }
}

export function registerMcpSettings(
  ipc: IpcHandlers,
  origins: readonly string[],
  settings: ReturnType<typeof createMcpSettings>,
  focusedWindow: () => BrowserWindow | null
): void {
  const id = z.uuid()
  const tools = z.array(mcpTool).min(1).max(mcpTool.options.length)
    .refine((selection) => new Set(selection).size === selection.length)
  ipc.handle(IPC.inspectMcp, createHandler(origins, z.tuple([]), settings.inspect))
  ipc.handle(IPC.setMcpWorkspace, createHandler(origins, z.tuple([id.nullable()]), async (workspaceId) => {
    try {
      return await settings.changeListener(workspaceId)
    } catch (error) {
      throw workspaceId === null ? error : failedAs('mcp', 'mcp_start_failed', error)
    }
  }))
  ipc.handle(IPC.grantMcpClient, createHandler(origins, z.tuple([id, tools, z.enum(['en', 'it'])]), (workspaceId, selection, locale) => {
    const window = focusedWindow()
    return window ? settings.grant(window, workspaceId, selection, locale) : false
  }))
  ipc.handle(IPC.revokeMcpClient, createHandler(origins, z.tuple([id, id]), settings.revoke))
  ipc.handle(IPC.readMcpAudit, createHandler(origins, z.tuple([id]), settings.audit))
  ipc.handle(IPC.createMcpWorkspace, createHandler(origins, z.tuple([z.string().trim().min(1).max(100)]), settings.createWorkspace))
}
