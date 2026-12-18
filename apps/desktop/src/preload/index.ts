import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type SocialithApi } from '../shared/ipc'

// SECURITY.md §6: named functions only. Never expose ipcRenderer, a generic invoke or Node modules.
// Built as CommonJS: a sandboxed preload cannot be an ES module.
const api: SocialithApi = {
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url)
}

contextBridge.exposeInMainWorld('socialith', api)
