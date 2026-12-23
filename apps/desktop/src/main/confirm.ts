import { join } from 'node:path'
import { app, BrowserWindow, screen } from 'electron'
import type { ConfirmContent, ConfirmRequest } from '../shared/confirm'
import { errorDetails, logEvent } from './services/app-log'

/** In memory and apart from the app page: no shared storage, channel, service worker or renderer process. */
export const CONFIRM_PARTITION = 'confirmation'

const width = 480
/** A page that has not reported itself by now never will: close it, which refuses. */
const loadTimeout = 10_000

let pageUrl = ''
let open = false

export function setConfirmPage(url: string): void {
  pageUrl = url
}

/** Only colors depend on this answer from the app page, and anything but "light" is "dark". */
async function ownerTheme(owner: BrowserWindow): Promise<ConfirmContent['theme']> {
  const theme: unknown = await Promise.race([
    owner.webContents.executeJavaScript('document.documentElement.dataset.theme').catch(() => null),
    new Promise((resolve) => setTimeout(resolve, 500, null))
  ])
  return theme === 'light' ? 'light' : 'dark'
}

/**
 * Asks the operator in an app-styled modal window that main owns (ADR 0008). True only when that window's own page
 * answers yes. Closing it, a crash, a failed load or a second request while one is open all mean no.
 */
export async function confirmInApp(owner: BrowserWindow, request: ConfirmRequest): Promise<boolean> {
  // One at a time: a second window over the first could be approved by mistake.
  if (open) return false
  open = true
  try {
    return await ask(owner, request)
  } finally {
    open = false
  }
}

async function ask(owner: BrowserWindow, request: ConfirmRequest): Promise<boolean> {
  const theme = await ownerTheme(owner)
  if (owner.isDestroyed()) return false
  const window = new BrowserWindow({
    parent: owner,
    modal: true,
    show: false,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    width,
    height: 320,
    useContentSize: true,
    title: request.title,
    backgroundColor: theme === 'light' ? '#FFFFFF' : '#11151D',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/confirm.cjs'),
      partition: CONFIRM_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged
    }
  })
  window.removeMenu()
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  return new Promise<boolean>((resolve) => {
    let approved = false
    const close = (): void => { if (!window.isDestroyed()) window.destroy() }
    const failed = (error: unknown): void => {
      logEvent({ level: 'error', source: 'app', event: 'confirmation_failed', ...errorDetails(error) })
      close()
    }
    const watchdog = setTimeout(failed, loadTimeout, new Error('Confirmation page timed out'))
    const fromPage = ({ senderFrame }: { senderFrame: { parent: unknown } | null }): boolean =>
      senderFrame !== null && senderFrame.parent === null

    // This window's own IPC, never ipcMain: no other page can read the request or answer it.
    const { ipc } = window.webContents
    ipc.handle('confirmation:read', (event) => fromPage(event) ? { ...request, theme } satisfies ConfirmContent : null)
    ipc.on('confirmation:ready', (event, height: unknown) => {
      if (!fromPage(event) || typeof height !== 'number' || !Number.isFinite(height)) return
      clearTimeout(watchdog)
      const bounds = owner.getBounds()
      const { workArea } = screen.getDisplayMatching(bounds)
      const fitted = Math.round(Math.max(180, Math.min(height, 640, workArea.height - 80)))
      window.setContentSize(width, fitted)
      window.setPosition(Math.round(bounds.x + (bounds.width - width) / 2), Math.round(bounds.y + (bounds.height - fitted) / 2))
      window.show()
      window.webContents.focus()
    })
    ipc.on('confirmation:answer', (event, answer: unknown) => {
      if (!fromPage(event)) return
      approved = answer === true
      close()
    })

    window.once('closed', () => {
      clearTimeout(watchdog)
      // Windows does not always give the focus back to the parent.
      if (!owner.isDestroyed()) owner.focus()
      resolve(approved && !owner.isDestroyed())
    })
    window.webContents.once('render-process-gone', (_event, { reason, exitCode }) => {
      if (reason !== 'clean-exit') logEvent({ level: 'error', source: 'renderer', event: 'renderer_gone', goneReason: reason, exitCode })
      close()
    })
    window.loadURL(pageUrl).catch((error: unknown) => {
      // A window closed while loading also rejects here: that is an answer, not a failure.
      if (!window.isDestroyed()) failed(error)
    })
  })
}
