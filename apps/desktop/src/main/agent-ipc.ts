import { spawn } from 'node:child_process'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { app, dialog, type BrowserWindow, type WebContents } from 'electron'
import { z } from 'zod'
import { confirmInApp } from './confirm'
import type { AgentSettings, AgentText, AgentTurnRequest, ClaudeEvent, ClaudeSettings } from '../shared/agent'
import type { RunKind } from '../shared/activity'
import type { AiStage } from '../shared/skills'
import { IPC } from '../shared/ipc'
import { brandInput } from '../shared/brand'
import { competitorNiche } from '../shared/competitors'
import { CLI_PROVIDERS } from '../shared/ai-provider'
import { aiDefaultsPatch, providerDefault, sectionChoice } from '../shared/ai-defaults'
import { cliTurnOptions, createAiDefaults } from './services/ai-defaults'
import { researchBrand } from './services/brand-research'
import { researchCompetitors } from './services/competitor-research'
import { proposeIdeas } from './services/propose-ideas'
import { generateFieldsRequest } from '../shared/content-fields'
import { generateContentFields, listGenerationModels } from './services/content-fields'
import { generateScenesRequest } from '../shared/scenes'
import { generateScenes } from './services/scenes'
import { proposeWeekRequest } from '../shared/plan'
import { proposeWeek } from './services/plan-week'
import { readPostImages } from './services/post-images'
import { MCP_TOOLS, type McpTool } from '../shared/mcp'
import { claudeEnv, createClaudeTerminal, readClaudeAccount, readClaudeAuth } from './agents/claude'
import { runClaudeTurn } from './agents/claude-turn'
import { platformEnv, readCodexLogin, runWorkspaceCodexTurn } from './agents/codex'
import { discoverExecutable } from './agents/discover'
import { createAgentSessions, type TurnOptions } from './agents/sessions'
import { createHandler, type IpcHandlers } from './ipc'
import { mcpTool } from './mcp/access'
import { startMcpServer } from './mcp/http'
import { getWorkspace } from './services/drafts'
import { activeSkills } from './skills/catalog'
import type { Store } from './storage/store'
import { statusOutcome, type RunTracker } from './services/run-tracker'

const savedSettings = z.object({ executable: z.string().refine(isAbsolute) })
const toolList = z.array(mcpTool).max(MCP_TOOLS.length).refine((tools) => new Set(tools).size === tools.length)
const locale = z.enum(['en', 'it'])
const cols = z.int().min(2).max(500)
const rows = z.int().min(2).max(200)

/** startAgentTurn arguments: the renderer's turn ID and the request. */
export const turnArgs = z.tuple([
  z.uuid(),
  z.strictObject({
    workspaceId: z.uuid(),
    prompt: z.string().trim().min(1).max(16_384).optional(),
    tools: toolList,
    locale
  })
])

/** startClaudeSession arguments: the renderer's session ID and the request. */
export const claudeStartArgs = z.tuple([
  z.uuid(),
  z.strictObject({ workspaceId: z.uuid(), tools: toolList, resume: z.boolean(), dark: z.boolean(), cols, rows, locale })
])
/** Which agent's sign-in to open. The command is built in main from saved settings only. */
export const signInArgs = z.tuple([z.enum(['codex', 'claude'])])
/** Keystrokes or one paste. */
export const claudeInputArgs = z.tuple([z.uuid(), z.string().min(1).max(65_536)])
export const claudeResizeArgs = z.tuple([z.uuid(), cols, rows])

const confirmation = {
  en: {
    title: (agent: string) => 'Allow ' + agent + ' tools',
    message: (agent: string, workspace: string, scope: string) =>
      'Allow ' + agent + ' to use these tools in ' + workspace + ' for this ' + scope + '?',
    scopes: { message: 'message', session: 'session' },
    allow: 'Allow',
    cancel: 'Cancel'
  },
  it: {
    title: (agent: string) => 'Consenti strumenti a ' + agent,
    message: (agent: string, workspace: string, scope: string) =>
      'Consentire a ' + agent + ' di usare questi strumenti in ' + workspace + ' per ' + scope + '?',
    scopes: { message: 'questo messaggio', session: 'questa sessione' },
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

/** Signs in the dedicated Claude profile with the user's subscription, in the user's own terminal (ADR 0005). */
export function claudeSignInCommand(executable: string, configDir: string): string {
  return '$env:CLAUDE_CONFIG_DIR = ' + quote(configDir) + '; & ' + quote(executable) + ' auth login --claudeai'
}

type PageEvents = Pick<WebContents, 'on' | 'once' | 'removeListener' | 'isDestroyed'>

/**
 * Calls `lost` when the page that started a session goes away: closed, crashed or reloaded.
 * A reload or a crash keeps the WebContents, so `destroyed` alone would orphan the session. Returns an unsubscribe.
 */
export function onPageLost(sender: PageEvents, lost: () => void): () => void {
  const navigated = (details: { isMainFrame: boolean; isSameDocument: boolean }) => {
    if (details.isMainFrame && !details.isSameDocument) lost()
  }
  sender.once('destroyed', lost)
  sender.once('render-process-gone', lost)
  sender.on('did-start-navigation', navigated)
  return () => {
    if (sender.isDestroyed()) return
    sender.removeListener('destroyed', lost)
    sender.removeListener('render-process-gone', lost)
    sender.removeListener('did-start-navigation', navigated)
  }
}

export function registerAgent(
  ipc: IpcHandlers, origins: readonly string[], store: Store, window: () => BrowserWindow | null, dataDir: string, runs: RunTracker
): Pick<ReturnType<typeof createAgentSessions>, 'start' | 'cancel'> {
  const file = join(dataDir, 'agent-settings.json')
  const codexHome = join(dataDir, 'codex-home')
  const claudeFile = join(dataDir, 'claude-settings.json')
  const claudeHome = join(dataDir, 'claude-home')
  const claudeSessions = join(dataDir, 'claude-sessions')
  const claudeTurnsDir = join(dataDir, 'claude-turns')
  const defaults = createAiDefaults(join(dataDir, 'ai-defaults.json'))
  // ADR 0005 and 0007: a personal pilot. Packaged builds refuse terminal sessions and Claude models unless the owner opts
  // in. Setup and sign-in checks stay available: they run only the official status and login commands.
  const claudeAvailable = !app.isPackaged || process.env['SOCIALITH_CLAUDE_TERMINAL'] === '1'

  async function savedExecutable(path: string): Promise<string | null> {
    try {
      const parsed = savedSettings.safeParse(JSON.parse(await readFile(path, 'utf8')))
      return parsed.success ? parsed.data.executable : null
    } catch {
      return null
    }
  }

  /** The path comes from a native dialog in main, never from the renderer. */
  async function chooseExecutable(path: string, name: string): Promise<void> {
    const owner = window()
    if (!owner) return
    const result = await dialog.showOpenDialog(owner, {
      properties: ['openFile'],
      filters: process.platform === 'win32' ? [{ name, extensions: ['exe'] }] : []
    })
    const chosen = result.filePaths[0]
    if (!result.canceled && chosen && (await stat(chosen)).isFile()) {
      await writeFile(path, JSON.stringify({ executable: chosen }), 'utf8')
    }
  }

  /** Saved only when the user asks. Discovery runs again here and checks the file, so the renderer never sends a path. */
  async function saveDetected(path: string, name: 'codex' | 'claude'): Promise<void> {
    const found = await discoverExecutable(name)
    if (found) await writeFile(path, JSON.stringify({ executable: found }), 'utf8')
  }

  /**
   * Both profiles are read with status commands only, never a model call. The usual profile is information, as in Orca:
   * sessions always use the dedicated one (ADR 0005 isolation).
   */
  async function inspect(): Promise<AgentSettings> {
    const path = await savedExecutable(file)
    const detected = path ? null : await discoverExecutable('codex')
    const found = path ?? detected
    const usual = found ? readCodexLogin(found, platformEnv(), false) : null
    if (!path) return { executable: null, signInCommand: null, detected, account: null, usual: await usual }
    // Codex refuses a CODEX_HOME that does not exist, so the sign-in command needs it first.
    await mkdir(codexHome, { recursive: true })
    const [account, usualAccount] = await Promise.all([readCodexLogin(path, { ...platformEnv(), CODEX_HOME: codexHome }, true), usual])
    return { executable: path, signInCommand: signInCommand(path, codexHome), detected: null, account, usual: usualAccount }
  }

  async function inspectClaude(): Promise<ClaudeSettings> {
    const path = await savedExecutable(claudeFile)
    const detected = path ? null : await discoverExecutable('claude')
    const found = path ?? detected
    const usual = found ? readClaudeAccount(found, platformEnv()) : null
    if (!path) return { executable: null, signInCommand: null, detected, account: null, usual: await usual }
    await mkdir(claudeHome, { recursive: true })
    const [account, usualAccount] = await Promise.all([readClaudeAccount(path, claudeEnv(claudeHome)), usual])
    return { executable: path, signInCommand: claudeSignInCommand(path, claudeHome), detected: null, account, usual: usualAccount }
  }

  /**
   * Opens the official sign-in in a separate PowerShell window, as if the user had pasted the command. The CLI's own
   * browser flow runs there: the app never sees the code or the credentials (ADR 0005). Windows only, like the command.
   */
  async function openSignIn(agent: 'codex' | 'claude'): Promise<boolean> {
    if (process.platform !== 'win32') return false
    const path = await savedExecutable(agent === 'codex' ? file : claudeFile)
    if (!path) return false
    const home = agent === 'codex' ? codexHome : claudeHome
    await mkdir(home, { recursive: true })
    const command = agent === 'codex' ? signInCommand(path, home) : claudeSignInCommand(path, home)
    const powershell = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    // -EncodedCommand avoids a second layer of quoting. A detached console child gets its own window.
    spawn(powershell, ['-NoExit', '-NoProfile', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')],
      { env: platformEnv(), detached: true, stdio: 'ignore', shell: false }).unref()
    return true
  }

  async function confirmTools(
    agent: string, scope: 'message' | 'session', request: { workspaceId: string; tools: McpTool[]; locale: 'en' | 'it' }
  ): Promise<boolean> {
    const owner = window()
    if (!owner) return false
    const labels = confirmation[request.locale]
    return confirmInApp(owner, {
      title: labels.title(agent),
      message: labels.message(agent, getWorkspace(store, request.workspaceId).name, labels.scopes[scope]),
      detail: request.tools.join('\n'),
      cancel: labels.cancel,
      confirm: labels.allow,
      locale: request.locale
    })
  }

  const codexSessions = createAgentSessions({
    settings: async () => {
      const path = await savedExecutable(file)
      return path ? { executable: path, codexHome } : null
    },
    confirmTools: (request: AgentTurnRequest) => confirmTools('Codex', 'message', request),
    runTurn: (settings, input, observer) => runWorkspaceCodexTurn(store, settings, input, observer)
  })

  async function claudeSettings() {
    const path = await savedExecutable(claudeFile)
    if (!path) return null
    await mkdir(claudeHome, { recursive: true })
    return { executable: path, configDir: claudeHome }
  }

  // Its own slot, so Codex and Claude Code can run at the same time.
  const claudeTurns = createAgentSessions({
    provider: 'claude',
    settings: async () => {
      const settings = await claudeSettings()
      if (!settings) return null
      await mkdir(claudeTurnsDir, { recursive: true })
      return { ...settings, cwd: claudeTurnsDir }
    },
    // Runs never carry MCP tools (ADR 0007).
    confirmTools: async () => false,
    runTurn: async (settings, input, observer) => claudeAvailable ? runClaudeTurn(settings, input, observer) : 'unavailable'
  })

  /** Every feature with a provider choice goes through here. A turn id is unique, so a cancel reaches only its own turn. */
  const sessions: ReturnType<typeof registerAgent> = {
    start: (turnId, request, onText, options = {}) =>
      (options.provider === 'claude' ? claudeTurns : codexSessions).start(turnId, request, onText, options),
    cancel: (turnId) => {
      codexSessions.cancel(turnId)
      claudeTurns.cancel(turnId)
    }
  }

  const claude = createClaudeTerminal({
    settings: claudeSettings,
    authenticate: readClaudeAuth,
    confirmTools: (request) => confirmTools('Claude Code', 'session', request),
    prepareWorkspace: async (workspaceId) => {
      const cwd = join(claudeSessions, getWorkspace(store, workspaceId).id)
      await mkdir(cwd, { recursive: true })
      return cwd
    },
    openMcp: async (workspaceId, tools) => {
      const mcp = await startMcpServer({ store, workspaceId, port: 0 })
      try {
        // One audited client grant for the session (ADR 0005).
        return { url: 'http://127.0.0.1:' + mcp.port + '/mcp', token: mcp.grant(tools).token, close: mcp.close }
      } catch (error) {
        await mcp.close()
        throw error
      }
    },
    // Loaded on first use: a native module that fails to load disables only the terminal, not the app.
    // The bundled ConPTY DLL: with the system one, kill() forks process.execPath as Node, which the packaged app's
    // runAsNode fuse turns into a second app instance (ADR 0005).
    spawn: async (executable, args, { cwd, env, cols, rows }) => {
      const { spawn } = await import('node-pty')
      return spawn(executable, args, { name: 'xterm-256color', cwd, env, cols, rows, useConpty: true, useConptyDll: true })
    }
  })
  app.on('before-quit', () => claude.endAll())

  ipc.handle(IPC.inspectAgent, createHandler(origins, z.tuple([]), inspect))

  ipc.handle(IPC.chooseCodexExecutable, createHandler(origins, z.tuple([]), async () => {
    await chooseExecutable(file, 'Codex')
    return inspect()
  }))

  ipc.handle(IPC.saveDetectedCodexExecutable, createHandler(origins, z.tuple([]), async () => {
    await saveDetected(file, 'codex')
    return inspect()
  }))

  /** Stops the turn, or keeps it from starting. The tracker knows only the runs it follows, not a model list. */
  function cancelTurn(turnId: string): void {
    runs.cancel(turnId)
    sessions.cancel(turnId)
  }

  async function whileOpen<T>(sender: WebContents, turnId: string, run: () => Promise<T>): Promise<T> {
    const cancel = () => cancelTurn(turnId)
    sender.once('destroyed', cancel)
    try {
      return await run()
    } finally {
      if (!sender.isDestroyed()) sender.removeListener('destroyed', cancel)
    }
  }

  /**
   * Runs a feature with sessions that report its steps, and that start nothing once the operator has cancelled. The skills of its
   * `stage` are read once, so the history names the ones the prompt really followed.
   */
  function tracked<T extends string | { status: string }>(
    sender: WebContents, id: string, kind: RunKind, workspaceId: string | null, choice: Pick<TurnOptions, 'provider' | 'model'>,
    work: (trackedSessions: typeof sessions, skills: readonly string[]) => Promise<T>, stage?: AiStage
  ): Promise<T> {
    const skills = stage ? activeSkills(store, stage) : null
    return whileOpen(sender, id, () => runs.track({ id, kind, workspaceId, provider: choice.provider ?? 'codex', model: choice.model ?? null, skills },
      (report, signal) => {
        signal.addEventListener('abort', () => sessions.cancel(id), { once: true })
        return work({ ...sessions, start: async (turnId, request, onText, options) =>
          signal.aborted ? 'cancelled' : sessions.start(turnId, request, onText, { ...options, onStep: report }) }, skills ?? [])
      }, { outcome: (result, cancelled) => cancelled ? 'cancelled' : statusOutcome(typeof result === 'string' ? result : result.status) }))
  }

  ipc.handle(IPC.startAgentTurn, (event, ...input) => createHandler(origins, turnArgs, (turnId, request) => {
    const onText = (delta: string) => {
      if (!event.sender.isDestroyed()) event.sender.send(IPC.agentText, { turnId, delta } satisfies AgentText)
    }
    if (request.prompt === undefined) return whileOpen(event.sender, turnId, () => sessions.start(turnId, request, onText))
    const choice = cliTurnOptions(providerDefault(defaults.read(), 'codex'))
    return tracked(event.sender, turnId, 'chat', request.workspaceId, choice, (sessions) => sessions.start(turnId, request, onText, choice))
  })(event, ...input))

  const researchArgs = z.tuple([z.uuid(), z.uuid(), competitorNiche, z.enum(['en', 'it'])])
  ipc.handle(IPC.researchCompetitors, (event, ...input) => createHandler(origins, researchArgs, (turnId, workspaceId, niche, locale) => {
    const choice = cliTurnOptions(sectionChoice(defaults.read(), 'research'))
    return tracked(event.sender, turnId, 'competitors', workspaceId, choice, (sessions) =>
      researchCompetitors(store, sessions, turnId, workspaceId, niche, locale, choice))
  })(event, ...input))

  ipc.handle(IPC.researchBrand, (event, ...input) => createHandler(origins, z.tuple([z.uuid(), brandInput, z.enum(['en', 'it'])]),
    (turnId, brand, language) => {
      const choice = cliTurnOptions(sectionChoice(defaults.read(), 'research'))
      return tracked(event.sender, turnId, 'brand', null, choice, (sessions) => researchBrand(store, sessions, turnId, brand, language, choice))
    })(event, ...input))

  ipc.handle(IPC.proposeIdeas, (event, ...input) => createHandler(origins, z.tuple([z.uuid(), z.uuid(), z.enum(['en', 'it'])]),
    (turnId, workspaceId, language) => {
      const choice = cliTurnOptions(sectionChoice(defaults.read(), 'research'))
      return tracked(event.sender, turnId, 'ideas', workspaceId, choice, (sessions, skills) =>
        proposeIdeas(store, sessions, turnId, workspaceId, language, skills, choice), 'ideas')
    })(event, ...input))

  ipc.handle(IPC.readAiDefaults, createHandler(origins, z.tuple([]), () => defaults.read()))
  ipc.handle(IPC.saveAiDefaults, createHandler(origins, z.tuple([aiDefaultsPatch]), (patch) => defaults.save(patch)))

  const locale = z.enum(['en', 'it'])
  ipc.handle(IPC.listGenerationModels, (event, ...input) => createHandler(origins, z.tuple([z.uuid(), z.uuid(), z.enum(CLI_PROVIDERS), locale]),
    (turnId, workspaceId, provider, language) => whileOpen(event.sender, turnId, () =>
      listGenerationModels(sessions, turnId, getWorkspace(store, workspaceId).id, provider, language)))(event, ...input))
  ipc.handle(IPC.generateContentFields, (event, ...input) => createHandler(origins, z.tuple([z.uuid(), z.uuid(), generateFieldsRequest, locale]),
    (turnId, workspaceId, request, language) => tracked(event.sender, turnId, 'contentFields', workspaceId, request, (sessions, skills) =>
      generateContentFields(store, sessions, turnId, getWorkspace(store, workspaceId).id, request, language, skills,
        (assetIds) => readPostImages(store, workspaceId, assetIds)), 'caption'))(event, ...input))
  ipc.handle(IPC.generateScenes, (event, ...input) => createHandler(origins, z.tuple([z.uuid(), z.uuid(), generateScenesRequest, locale]),
    (turnId, workspaceId, request, language) => tracked(event.sender, turnId, 'scenes', workspaceId, request, (sessions, skills) =>
      generateScenes(store, sessions, turnId, getWorkspace(store, workspaceId).id, request, language, skills), request.format))(event, ...input))
  ipc.handle(IPC.proposeWeek, (event, ...input) => createHandler(origins, z.tuple([z.uuid(), z.uuid(), proposeWeekRequest, locale]),
    (turnId, workspaceId, request, language) => tracked(event.sender, turnId, 'weekPlan', workspaceId, request, (sessions, skills) =>
      proposeWeek(store, sessions, turnId, workspaceId, request, language, skills), 'plan'))(event, ...input))

  ipc.handle(IPC.cancelAgentTurn, createHandler(origins, z.tuple([z.uuid()]), cancelTurn))

  ipc.handle(IPC.inspectClaude, createHandler(origins, z.tuple([]), inspectClaude))
  ipc.handle(IPC.openAgentSignIn, createHandler(origins, signInArgs, openSignIn))

  ipc.handle(IPC.chooseClaudeExecutable, createHandler(origins, z.tuple([]), async () => {
    await chooseExecutable(claudeFile, 'Claude Code')
    return inspectClaude()
  }))

  ipc.handle(IPC.saveDetectedClaudeExecutable, createHandler(origins, z.tuple([]), async () => {
    await saveDetected(claudeFile, 'claude')
    return inspectClaude()
  }))

  // Output goes only to the page that started the session. Closing that page ends it.
  ipc.handle(IPC.startClaudeSession, (event, ...input) => createHandler(origins, claudeStartArgs, async (sessionId, request) => {
    if (!claudeAvailable) return 'unavailable'
    const sender: WebContents = event.sender
    const send = (message: ClaudeEvent) => {
      if (!sender.isDestroyed()) sender.send(IPC.claudeEvent, message)
    }
    const unwatch = onPageLost(sender, () => claude.end(sessionId))
    const status = await claude.start(sessionId, request, {
      output: (data) => send({ sessionId, data }),
      exit: (exitCode) => {
        unwatch()
        send({ sessionId, exitCode })
      }
    })
    if (status !== 'started') unwatch()
    return status
  })(event, ...input))

  ipc.handle(IPC.writeClaudeSession, createHandler(origins, claudeInputArgs, (sessionId, data) => claude.write(sessionId, data)))
  ipc.handle(IPC.resizeClaudeSession, createHandler(origins, claudeResizeArgs, (sessionId, c, r) => claude.resize(sessionId, c, r)))
  ipc.handle(IPC.endClaudeSession, createHandler(origins, z.tuple([z.uuid()]), (sessionId) => claude.end(sessionId)))
  // Strategy and Logs share these session slots.
  return sessions
}
