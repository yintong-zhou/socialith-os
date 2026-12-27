import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, net, protocol, safeStorage, session, shell } from 'electron'
import { z } from 'zod'
import icon from '../../resources/icon.png?asset'
import { IPC } from '../shared/ipc'
import { registerActivity } from './activity-ipc'
import { registerSkills } from './skills-ipc'
import { createRunTracker } from './services/run-tracker'
import { registerAgent } from './agent-ipc'
import { CONFIRM_PARTITION, setConfirmPage } from './confirm'
import { registerContentAi } from './content-ai-ipc'
import { createSecretStore } from './agents/secret-store'
import { registerEditorial } from './editorial-ipc'
import { createHandler, externalUrl, logIpcFailures, setLockCheck } from './ipc'
import { registerLogs } from './logs-ipc'
import { registerResearch } from './research-ipc'
import { McpStartupError } from './mcp/http'
import { createMcpSettings, registerMcpSettings } from './mcp/settings'
import { registerAppLock } from './app-lock-ipc'
import { registerProfile } from './profile-ipc'
import { registerPublications } from './publications-ipc'
import { RENDERER_INDEX_URL, RENDERER_ORIGIN, RENDERER_SCHEME, resolveRendererFile } from './renderer-file'
import { createAppLock } from './services/app-lock'
import { createAppLog, errorDetails, logEvent, setAppLog } from './services/app-log'
import { ServiceError } from './services/drafts'
import { openStore, type Store } from './storage/store'
import { registerStrategy } from './strategy-ipc'
import { registerVoice } from './voice-ipc'
import { registerStudio } from './studio-ipc'
import { registerWorkspaces } from './workspaces-ipc'

// Development gets its own data folder, so dev migrations never touch the installed app's data.
if (!app.isPackaged) app.setPath('userData', `${app.getPath('userData')} Dev`)

// Local log (SECURITY.md §6). After setPath, so development has its own.
const appLog = createAppLog(app.getPath('userData'))
setAppLog(appLog)
// The monitor only observes: Electron still handles the exception as before.
process.on('uncaughtExceptionMonitor', (error) =>
  logEvent({ level: 'error', source: 'app', event: 'uncaught_exception', ...errorDetails(error) }))
// This listener replaces Electron's default warning, so it prints its own. The raw reason only in development, and never in the log.
process.on('unhandledRejection', (reason) => {
  const details = errorDetails(reason)
  console.error('Unhandled rejection:', ...(app.isPackaged ? [details.errorName, details.errorCode ?? ''] : [reason]))
  logEvent({ level: 'error', source: 'app', event: 'unhandled_rejection', ...details })
})
app.on('child-process-gone', (_event, { type, reason, exitCode }) => {
  if (reason === 'clean-exit') return
  logEvent({ level: 'error', source: 'app', event: 'child_process_gone', processType: type, goneReason: reason, exitCode })
})

// The production renderer is served from app://renderer instead of file://, so it has a real origin.
protocol.registerSchemesAsPrivileged([
  { scheme: RENDERER_SCHEME, privileges: { standard: true, secure: true } }
])

const rendererRoot = join(import.meta.dirname, '../renderer')
const devServerUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']
// IPC callers: the app page, plus the Vite dev server in development only.
const trustedOrigins = devServerUrl ? [RENDERER_ORIGIN, new URL(devServerUrl).origin] : [RENDERER_ORIGIN]
let store: Store | undefined
let mcp: ReturnType<typeof createMcpSettings> | undefined
let closingMcp = false
// Dialogs and pickers belong to this window. The focused one may be a confirmation window, or none.
let mainWindow: BrowserWindow | null = null

function logMcpStartupError(error: unknown): void {
  const message = error instanceof McpStartupError || error instanceof ServiceError ? error.message : 'Startup failed'
  console.error('MCP unavailable:', message)
  logEvent({ level: 'error', source: 'mcp', event: 'mcp_start_failed', ...errorDetails(error) })
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1440,
    height: 1000,
    minWidth: 360,
    minHeight: 480,
    show: false,
    title: 'SocialithOS',
    backgroundColor: '#0B0D12',
    icon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow = window
  window.once('closed', () => { if (mainWindow === window) mainWindow = null })
  window.once('ready-to-show', () => window.show())

  // The renderer never opens windows or navigates away (reloads of the same page are allowed);
  // external links go through window.socialith.openExternal.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => {
    if (event.url !== window.webContents.getURL()) event.preventDefault()
  })

  window.webContents.on('render-process-gone', (_event, { reason, exitCode }) => {
    if (reason !== 'clean-exit') logEvent({ level: 'error', source: 'renderer', event: 'renderer_gone', goneReason: reason, exitCode })
  })

  if (devServerUrl) {
    void window.loadURL(devServerUrl)
  } else {
    void window.loadURL(RENDERER_INDEX_URL)
  }
}

app.whenReady().then(() => {
  logEvent({ level: 'info', source: 'app', event: 'app_started' })
  // docs/DATABASE.md. Migrations ship inside app.asar, next to out/.
  try {
    store = openStore(app.getPath('userData'), join(import.meta.dirname, '../../drizzle'))
  } catch (error) {
    logEvent({ level: 'error', source: 'app', event: 'data_open_failed', ...errorDetails(error) })
    // Without this the process would stay alive with no window.
    dialog.showErrorBox('SocialithOS could not open its data', String(error))
    app.exit(1)
    return
  }

  mcp = createMcpSettings(store)
  void mcp.startFromEnvironment().catch(logMcpStartupError)
  delete process.env['SOCIALITH_MCP_TOKEN']

  // The app page, and the confirmation window in its own partition (ADR 0008).
  for (const target of [session.defaultSession, session.fromPartition(CONFIRM_PARTITION)]) {
    // Electron grants permission requests by default. The renderer needs none (SECURITY.md, T3).
    target.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
    target.setPermissionCheckHandler(() => false)
    target.protocol.handle(RENDERER_SCHEME, (request) => {
      const file = resolveRendererFile(rendererRoot, request.url)
      return file ? net.fetch(pathToFileURL(file).toString()) : new Response('Not found', { status: 404 })
    })
  }
  setConfirmPage(new URL('/confirm.html', devServerUrl ?? RENDERER_INDEX_URL).href)

  // SECURITY.md §6: one validated handler per channel in shared/ipc.ts. The lock is set before any handler can run.
  const ipc = logIpcFailures(ipcMain)
  const lock = createAppLock(join(app.getPath('userData'), 'app-lock.json'))
  setLockCheck(lock.isLocked)
  registerAppLock(ipc, trustedOrigins, lock)
  ipc.handle(
    IPC.openExternal,
    createHandler(trustedOrigins, z.tuple([externalUrl]), (url) => shell.openExternal(url))
  )
  registerMcpSettings(ipc, trustedOrigins, mcp, () => mainWindow)
  registerProfile(ipc, trustedOrigins, store)
  const runs = createRunTracker({
    store,
    publish: (activity) => {
      const page = mainWindow?.webContents
      // While locked the page shows only the unlock screen, and an update can hold a search query.
      if (page && !page.isDestroyed() && !lock.isLocked()) page.send(IPC.runUpdate, activity)
    }
  })
  registerActivity(ipc, trustedOrigins, runs)
  registerSkills(ipc, trustedOrigins, store)
  registerStudio(ipc, trustedOrigins, store, () => mainWindow, runs)
  registerWorkspaces(ipc, trustedOrigins, store, mcp, () => mainWindow)
  registerEditorial(ipc, trustedOrigins, store, () => mainWindow)
  registerPublications(ipc, trustedOrigins, store)
  registerResearch(ipc, trustedOrigins, store)
  const sessions = registerAgent(ipc, trustedOrigins, store, () => mainWindow, app.getPath('userData'), runs)
  // After whenReady: on Windows safeStorage reports no encryption before then (ADR 0006).
  const secrets = createSecretStore({ safeStorage, file: join(app.getPath('userData'), 'openrouter-key.bin') })
  const voiceSecrets = createSecretStore({ safeStorage, file: join(app.getPath('userData'), 'elevenlabs-key.bin') })
  registerContentAi(ipc, trustedOrigins, store, () => mainWindow, sessions, secrets, runs)
  registerStrategy(ipc, trustedOrigins, store, () => mainWindow, sessions, secrets, runs)
  registerVoice(ipc, trustedOrigins, store, () => mainWindow, voiceSecrets, runs)
  registerLogs(ipc, trustedOrigins, appLog, () => mainWindow, sessions, secrets, runs)

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('will-quit', (event) => {
  if (mcp) {
    event.preventDefault()
    if (closingMcp) return
    closingMcp = true
    void mcp.shutdown().catch((error: unknown) => {
      console.error('Could not stop MCP')
      logEvent({ level: 'warning', source: 'mcp', event: 'mcp_close_failed', ...errorDetails(error) })
    }).finally(() => {
      mcp = undefined
      // Retry after Electron has finished handling the cancelled will-quit event.
      setImmediate(() => app.quit())
    })
    return
  }
  if (store?.client.isOpen) store.close()
})
