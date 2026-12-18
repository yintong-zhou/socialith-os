import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, net, protocol, session } from 'electron'
import icon from '../../resources/icon.png?asset'
import { RENDERER_INDEX_URL, RENDERER_SCHEME, resolveRendererFile } from './renderer-file'

// The production renderer is served from app://renderer instead of file://, so it has a real origin.
protocol.registerSchemesAsPrivileged([
  { scheme: RENDERER_SCHEME, privileges: { standard: true, secure: true } }
])

const rendererRoot = join(import.meta.dirname, '../renderer')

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
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  window.once('ready-to-show', () => window.show())

  // The renderer never opens windows or navigates away (reloads of the same page are allowed);
  // external links get an explicit IPC path later (YIN-25).
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => {
    if (event.url !== window.webContents.getURL()) event.preventDefault()
  })

  const devServerUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devServerUrl) {
    void window.loadURL(devServerUrl)
  } else {
    void window.loadURL(RENDERER_INDEX_URL)
  }
}

app.whenReady().then(() => {
  // Electron grants permission requests by default. The renderer needs none (SECURITY.md, T3).
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
  session.defaultSession.setPermissionCheckHandler(() => false)

  protocol.handle(RENDERER_SCHEME, (request) => {
    const file = resolveRendererFile(rendererRoot, request.url)
    return file ? net.fetch(pathToFileURL(file).toString()) : new Response('Not found', { status: 404 })
  })

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
