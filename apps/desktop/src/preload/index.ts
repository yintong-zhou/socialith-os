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
  listStudioWorkspaces: () => ipcRenderer.invoke(IPC.listStudioWorkspaces),
  createStudioWorkspace: (name) => ipcRenderer.invoke(IPC.createStudioWorkspace, name),
  readStudioLibrary: (workspaceId) => ipcRenderer.invoke(IPC.readStudioLibrary, workspaceId),
  readStudioVersions: (workspaceId, draftId) => ipcRenderer.invoke(IPC.readStudioVersions, workspaceId, draftId),
  saveStudioDraft: (workspaceId, draft, fields) => ipcRenderer.invoke(IPC.saveStudioDraft, workspaceId, draft, fields),
  saveStudioTemplate: (workspaceId, input) => ipcRenderer.invoke(IPC.saveStudioTemplate, workspaceId, input),
  importStudioAsset: (workspaceId) => ipcRenderer.invoke(IPC.importStudioAsset, workspaceId),
  readStudioPreview: (workspaceId, assetId) => ipcRenderer.invoke(IPC.readStudioPreview, workspaceId, assetId),
  exportStudioPackage: (workspaceId, draftId, versionId) => ipcRenderer.invoke(IPC.exportStudioPackage, workspaceId, draftId, versionId),
  listEditorialCalendar: (workspaceId) => ipcRenderer.invoke(IPC.listEditorialCalendar, workspaceId),
  readEditorialDetail: (workspaceId, draftId) => ipcRenderer.invoke(IPC.readEditorialDetail, workspaceId, draftId),
  submitEditorialReview: (workspaceId, ref, plan) => ipcRenderer.invoke(IPC.submitEditorialReview, workspaceId, ref, plan),
  decideEditorialReview: (workspaceId, ref, decision, locale) => ipcRenderer.invoke(IPC.decideEditorialReview, workspaceId, ref, decision, locale),
  exportApprovedPackage: (workspaceId, ref) => ipcRenderer.invoke(IPC.exportApprovedPackage, workspaceId, ref)
}

contextBridge.exposeInMainWorld('socialith', api)
