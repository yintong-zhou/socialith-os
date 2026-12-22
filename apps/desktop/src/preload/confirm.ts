import { contextBridge, ipcRenderer } from 'electron'
import type { ConfirmApi } from '../shared/confirm'

// Type imports only: a sandboxed preload cannot require the chunk a shared runtime value would become.
// Built as CommonJS, like index.ts.
contextBridge.exposeInMainWorld('confirmation', {
  read: () => ipcRenderer.invoke('confirmation:read'),
  ready: (height) => ipcRenderer.send('confirmation:ready', height),
  answer: (approved) => ipcRenderer.send('confirmation:answer', approved)
} satisfies ConfirmApi)
