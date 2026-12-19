import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type SocialithApi } from '../shared/ipc'

// SECURITY.md §6: named functions only. Never expose ipcRenderer, a generic invoke or Node modules.
// Built as CommonJS: a sandboxed preload cannot be an ES module.
const api: SocialithApi = {
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url),
  inspectMcp: () => ipcRenderer.invoke(IPC.inspectMcp),
  setMcpWorkspace: (workspaceId) => ipcRenderer.invoke(IPC.setMcpWorkspace, workspaceId),
  grantMcpClient: (workspaceId, tools, locale) => ipcRenderer.invoke(IPC.grantMcpClient, workspaceId, tools, locale),
  revokeMcpClient: (workspaceId, clientId) => ipcRenderer.invoke(IPC.revokeMcpClient, workspaceId, clientId),
  readMcpAudit: (workspaceId) => ipcRenderer.invoke(IPC.readMcpAudit, workspaceId),
  createMcpWorkspace: (name) => ipcRenderer.invoke(IPC.createMcpWorkspace, name),
  listWorkspaces: () => ipcRenderer.invoke(IPC.listWorkspaces),
  createWorkspace: (name) => ipcRenderer.invoke(IPC.createWorkspace, name),
  listResearchIdeas: (workspaceId) => ipcRenderer.invoke(IPC.listResearchIdeas, workspaceId),
  addResearchIdea: (workspaceId, idea) => ipcRenderer.invoke(IPC.addResearchIdea, workspaceId, idea),
  setResearchIdeaStatus: (workspaceId, ideaId, status) => ipcRenderer.invoke(IPC.setResearchIdeaStatus, workspaceId, ideaId, status)
}

contextBridge.exposeInMainWorld('socialith', api)
