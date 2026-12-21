import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, net, protocol, safeStorage, session, shell } from 'electron'
import { z } from 'zod'
import icon from '../../resources/icon.png?asset'
import { IPC } from '../shared/ipc'
import { registerAgent } from './agent-ipc'
import { createSecretStore } from './agents/secret-store'
import { registerEditorial } from './editorial-ipc'
import { createHandler, externalUrl, setLockCheck } from './ipc'
import { registerResearch } from './research-ipc'
import { McpStartupError } from './mcp/http'
import { createMcpSettings, registerMcpSettings } from './mcp/settings'
import { registerAppLock } from './app-lock-ipc'
import { registerProfile } from './profile-ipc'
import { RENDERER_INDEX_URL, RENDERER_ORIGIN, RENDERER_SCHEME, resolveRendererFile } from './renderer-file'
import { createAppLock } from './services/app-lock'
import { ServiceError } from './services/drafts'
import { openStore, type Store } from './storage/store'
import { registerStrategy } from './strategy-ipc'
import { registerStudio } from './studio-ipc'

// Development gets its own data folder, so dev migrations never touch the installed app's data.
if (!app.isPackaged) app.setPath('userData', `${app.getPath('userData')} Dev`)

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

function logMcpStartupError(error: unknown): void {
  const message = error instanceof McpStartupError || error instanceof ServiceError ? error.message : 'Startup failed'
  console.error('MCP unavailable:', message)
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

  window.once('ready-to-show', () => window.show())

  // The renderer never opens windows or navigates away (reloads of the same page are allowed);
  // external links go through window.socialith.openExternal.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => {
    if (event.url !== window.webContents.getURL()) event.preventDefault()
  })

  if (devServerUrl) {
    void window.loadURL(devServerUrl)
  } else {
    void window.loadURL(RENDERER_INDEX_URL)
  }
}

app.whenReady().then(() => {
  // docs/DATABASE.md. Migrations ship inside app.asar, next to out/.
  try {
    store = openStore(app.getPath('userData'), join(import.meta.dirname, '../../drizzle'))
  } catch (error) {
    // Without this the process would stay alive with no window.
    dialog.showErrorBox('SocialithOS could not open its data', String(error))
    app.exit(1)
    return
  }

  mcp = createMcpSettings(store)
  void mcp.startFromEnvironment().catch(logMcpStartupError)
  delete process.env['SOCIALITH_MCP_TOKEN']

  // Electron grants permission requests by default. The renderer needs none (SECURITY.md, T3).
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
  session.defaultSession.setPermissionCheckHandler(() => false)

  protocol.handle(RENDERER_SCHEME, (request) => {
    const file = resolveRendererFile(rendererRoot, request.url)
    return file ? net.fetch(pathToFileURL(file).toString()) : new Response('Not found', { status: 404 })
  })

  // SECURITY.md §6: one validated handler per channel in shared/ipc.ts. The lock is set before any handler can run.
  const lock = createAppLock(join(app.getPath('userData'), 'app-lock.json'))
  setLockCheck(lock.isLocked)
  registerAppLock(ipcMain, trustedOrigins, lock)
  ipcMain.handle(
    IPC.openExternal,
    createHandler(trustedOrigins, z.tuple([externalUrl]), (url) => shell.openExternal(url))
  )
  registerMcpSettings(ipcMain, trustedOrigins, mcp, () => BrowserWindow.getFocusedWindow())
  registerProfile(ipcMain, trustedOrigins, store)
  registerStudio(ipcMain, trustedOrigins, store, () => BrowserWindow.getFocusedWindow())
  registerEditorial(ipcMain, trustedOrigins, store, () => BrowserWindow.getFocusedWindow())
  registerResearch(ipcMain, trustedOrigins, store)
  const sessions = registerAgent(ipcMain, trustedOrigins, store, () => BrowserWindow.getFocusedWindow(), app.getPath('userData'))
  // After whenReady: on Windows safeStorage reports no encryption before then (ADR 0006).
  const secrets = createSecretStore({ safeStorage, file: join(app.getPath('userData'), 'openrouter-key.bin') })
  registerStrategy(ipcMain, trustedOrigins, store, () => BrowserWindow.getFocusedWindow(), sessions, secrets)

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
    void mcp.shutdown().catch(() => console.error('Could not stop MCP')).finally(() => {
      mcp = undefined
      // Retry after Electron has finished handling the cancelled will-quit event.
      setImmediate(() => app.quit())
    })
    return
  }
  if (store?.client.isOpen) store.close()
})
