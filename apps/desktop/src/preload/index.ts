import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { RunActivity } from '../shared/activity'
import type { AgentText, ClaudeEvent } from '../shared/agent'
import { IPC, type SocialithApi } from '../shared/ipc'

// SECURITY.md §6: named functions only. Never expose ipcRenderer, a generic invoke or Node modules.
// Built as CommonJS: a sandboxed preload cannot be an ES module.
const api: SocialithApi = {
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url),
  appLockStatus: () => ipcRenderer.invoke(IPC.appLockStatus),
  signOut: () => ipcRenderer.invoke(IPC.signOut),
  unlockApp: (password) => ipcRenderer.invoke(IPC.unlockApp, password),
  setAppPassword: (current, next) => ipcRenderer.invoke(IPC.setAppPassword, current, next),
  removeAppPassword: (current) => ipcRenderer.invoke(IPC.removeAppPassword, current),
  readProfile: () => ipcRenderer.invoke(IPC.readProfile),
  createProfile: (displayName) => ipcRenderer.invoke(IPC.createProfile, displayName),
  updateProfile: (displayName) => ipcRenderer.invoke(IPC.updateProfile, displayName),
  inspectMcp: () => ipcRenderer.invoke(IPC.inspectMcp),
  setMcpWorkspace: (workspaceId) => ipcRenderer.invoke(IPC.setMcpWorkspace, workspaceId),
  grantMcpClient: (workspaceId, tools, locale) => ipcRenderer.invoke(IPC.grantMcpClient, workspaceId, tools, locale),
  revokeMcpClient: (workspaceId, clientId) => ipcRenderer.invoke(IPC.revokeMcpClient, workspaceId, clientId),
  readMcpAudit: (workspaceId) => ipcRenderer.invoke(IPC.readMcpAudit, workspaceId),
  createMcpWorkspace: (name) => ipcRenderer.invoke(IPC.createMcpWorkspace, name),
  listStudioWorkspaces: () => ipcRenderer.invoke(IPC.listStudioWorkspaces),
  createStudioWorkspace: (name) => ipcRenderer.invoke(IPC.createStudioWorkspace, name),
  renameWorkspace: (workspaceId, name) => ipcRenderer.invoke(IPC.renameWorkspace, workspaceId, name),
  deleteWorkspace: (workspaceId, locale) => ipcRenderer.invoke(IPC.deleteWorkspace, workspaceId, locale),
  saveAccount: (workspaceId, accountId, input) => ipcRenderer.invoke(IPC.saveAccount, workspaceId, accountId, input),
  removeAccount: (workspaceId, accountId) => ipcRenderer.invoke(IPC.removeAccount, workspaceId, accountId),
  readStudioLibrary: (workspaceId) => ipcRenderer.invoke(IPC.readStudioLibrary, workspaceId),
  readStudioVersions: (workspaceId, draftId) => ipcRenderer.invoke(IPC.readStudioVersions, workspaceId, draftId),
  saveStudioDraft: (workspaceId, draft, fields, ideaId, slotId) =>
    ipcRenderer.invoke(IPC.saveStudioDraft, workspaceId, draft, fields, ideaId, slotId),
  saveStudioTemplate: (workspaceId, input) => ipcRenderer.invoke(IPC.saveStudioTemplate, workspaceId, input),
  importStudioAsset: (workspaceId) => ipcRenderer.invoke(IPC.importStudioAsset, workspaceId),
  renderStudioMedia: (runId, workspaceId, input) => ipcRenderer.invoke(IPC.renderStudioMedia, runId, workspaceId, input),
  readStudioPreview: (workspaceId, assetId) => ipcRenderer.invoke(IPC.readStudioPreview, workspaceId, assetId),
  exportStudioPackage: (workspaceId, draftId, versionId) => ipcRenderer.invoke(IPC.exportStudioPackage, workspaceId, draftId, versionId),
  listGenerationModels: (turnId, workspaceId, provider, locale) => ipcRenderer.invoke(IPC.listGenerationModels, turnId, workspaceId, provider, locale),
  generateContentFields: (turnId, workspaceId, request, locale) =>
    ipcRenderer.invoke(IPC.generateContentFields, turnId, workspaceId, request, locale),
  generateScenes: (turnId, workspaceId, request, locale) => ipcRenderer.invoke(IPC.generateScenes, turnId, workspaceId, request, locale),
  generateImage: (turnId, workspaceId, request, locale) => ipcRenderer.invoke(IPC.generateImage, turnId, workspaceId, request, locale),
  listEditorialCalendar: (workspaceId) => ipcRenderer.invoke(IPC.listEditorialCalendar, workspaceId),
  readEditorialDetail: (workspaceId, draftId) => ipcRenderer.invoke(IPC.readEditorialDetail, workspaceId, draftId),
  submitEditorialReview: (workspaceId, ref, plan, accountId) => ipcRenderer.invoke(IPC.submitEditorialReview, workspaceId, ref, plan, accountId),
  decideEditorialReview: (workspaceId, ref, decision, locale) => ipcRenderer.invoke(IPC.decideEditorialReview, workspaceId, ref, decision, locale),
  exportApprovedPackage: (workspaceId, ref) => ipcRenderer.invoke(IPC.exportApprovedPackage, workspaceId, ref),
  copyApprovedCaption: (workspaceId, ref) => ipcRenderer.invoke(IPC.copyApprovedCaption, workspaceId, ref),
  archiveDraft: (workspaceId, draftId) => ipcRenderer.invoke(IPC.archiveDraft, workspaceId, draftId),
  listArchivedDrafts: (workspaceId) => ipcRenderer.invoke(IPC.listArchivedDrafts, workspaceId),
  restoreDraft: (workspaceId, draftId) => ipcRenderer.invoke(IPC.restoreDraft, workspaceId, draftId),
  listPlanSlots: (workspaceId) => ipcRenderer.invoke(IPC.listPlanSlots, workspaceId),
  savePlanSlot: (workspaceId, slotId, input) => ipcRenderer.invoke(IPC.savePlanSlot, workspaceId, slotId, input),
  deletePlanSlot: (workspaceId, slotId, locale) => ipcRenderer.invoke(IPC.deletePlanSlot, workspaceId, slotId, locale),
  proposeWeek: (turnId, workspaceId, request, locale) => ipcRenderer.invoke(IPC.proposeWeek, turnId, workspaceId, request, locale),
  listPublications: (workspaceId) => ipcRenderer.invoke(IPC.listPublications, workspaceId),
  recordPublication: (workspaceId, input) => ipcRenderer.invoke(IPC.recordPublication, workspaceId, input),
  removePublication: (workspaceId, publicationId) => ipcRenderer.invoke(IPC.removePublication, workspaceId, publicationId),
  setPublicationBoosted: (workspaceId, publicationId, boosted) => ipcRenderer.invoke(IPC.setPublicationBoosted, workspaceId, publicationId, boosted),
  setPublicationAccount: (workspaceId, publicationId, accountId) =>
    ipcRenderer.invoke(IPC.setPublicationAccount, workspaceId, publicationId, accountId),
  saveMetricSnapshot: (workspaceId, input) => ipcRenderer.invoke(IPC.saveMetricSnapshot, workspaceId, input),
  listResearchIdeas: (workspaceId) => ipcRenderer.invoke(IPC.listResearchIdeas, workspaceId),
  listComparisons: (workspaceId) => ipcRenderer.invoke(IPC.listComparisons, workspaceId),
  researchCompetitors: (turnId, workspaceId, niche, locale) => ipcRenderer.invoke(IPC.researchCompetitors, turnId, workspaceId, niche, locale),
  proposeIdeas: (turnId, workspaceId, request, locale) => ipcRenderer.invoke(IPC.proposeIdeas, turnId, workspaceId, request, locale),
  checkIdeaSources: (workspaceId, turnId) => ipcRenderer.invoke(IPC.checkIdeaSources, workspaceId, turnId),
  addResearchIdea: (workspaceId, idea) => ipcRenderer.invoke(IPC.addResearchIdea, workspaceId, idea),
  setResearchIdeaStatus: (workspaceId, ideaId, status) => ipcRenderer.invoke(IPC.setResearchIdeaStatus, workspaceId, ideaId, status),
  listReels: (workspaceId) => ipcRenderer.invoke(IPC.listReels, workspaceId),
  addReels: (workspaceId, reels) => ipcRenderer.invoke(IPC.addReels, workspaceId, reels),
  updateReel: (workspaceId, reelId, reel) => ipcRenderer.invoke(IPC.updateReel, workspaceId, reelId, reel),
  deleteReel: (workspaceId, reelId) => ipcRenderer.invoke(IPC.deleteReel, workspaceId, reelId),
  deleteAccountReels: (workspaceId, account) => ipcRenderer.invoke(IPC.deleteAccountReels, workspaceId, account),
  listBrandChecks: () => ipcRenderer.invoke(IPC.listBrandChecks),
  researchBrand: (turnId, input, locale) => ipcRenderer.invoke(IPC.researchBrand, turnId, input, locale),
  saveBrandReview: (checkId, review) => ipcRenderer.invoke(IPC.saveBrandReview, checkId, review),
  getNicheBrief: (workspaceId) => ipcRenderer.invoke(IPC.getNicheBrief, workspaceId),
  saveNicheBrief: (workspaceId, input) => ipcRenderer.invoke(IPC.saveNicheBrief, workspaceId, input),
  setNicheDecision: (workspaceId, input) => ipcRenderer.invoke(IPC.setNicheDecision, workspaceId, input),
  compareNiches: (workspaceIdA, workspaceIdB) => ipcRenderer.invoke(IPC.compareNiches, workspaceIdA, workspaceIdB),
  suggestNicheBrief: (requestId, workspaceId, request, locale) =>
    ipcRenderer.invoke(IPC.suggestNicheBrief, requestId, workspaceId, request, locale),
  cancelNicheSuggestion: (requestId) => ipcRenderer.invoke(IPC.cancelNicheSuggestion, requestId),
  inspectOpenRouter: () => ipcRenderer.invoke(IPC.inspectOpenRouter),
  setOpenRouterKey: (key) => ipcRenderer.invoke(IPC.setOpenRouterKey, key),
  clearOpenRouterKey: () => ipcRenderer.invoke(IPC.clearOpenRouterKey),
  listOpenRouterModels: () => ipcRenderer.invoke(IPC.listOpenRouterModels),
  inspectElevenLabs: () => ipcRenderer.invoke(IPC.inspectElevenLabs),
  setElevenLabsKey: (key) => ipcRenderer.invoke(IPC.setElevenLabsKey, key),
  clearElevenLabsKey: () => ipcRenderer.invoke(IPC.clearElevenLabsKey),
  listVoices: (workspaceId) => ipcRenderer.invoke(IPC.listVoices, workspaceId),
  createVoice: (runId, workspaceId, request, locale) => ipcRenderer.invoke(IPC.createVoice, runId, workspaceId, request, locale),
  readAiDefaults: () => ipcRenderer.invoke(IPC.readAiDefaults),
  saveAiDefaults: (patch) => ipcRenderer.invoke(IPC.saveAiDefaults, patch),
  readLogs: () => ipcRenderer.invoke(IPC.readLogs),
  previewLogAdvice: (request, locale) => ipcRenderer.invoke(IPC.previewLogAdvice, request, locale),
  requestLogAdvice: (requestId, workspaceId, request, token, locale) =>
    ipcRenderer.invoke(IPC.requestLogAdvice, requestId, workspaceId, request, token, locale),
  cancelLogAdvice: (requestId) => ipcRenderer.invoke(IPC.cancelLogAdvice, requestId),
  inspectAgent: () => ipcRenderer.invoke(IPC.inspectAgent),
  chooseCodexExecutable: () => ipcRenderer.invoke(IPC.chooseCodexExecutable),
  saveDetectedCodexExecutable: () => ipcRenderer.invoke(IPC.saveDetectedCodexExecutable),
  startAgentTurn: (turnId, request) => ipcRenderer.invoke(IPC.startAgentTurn, turnId, request),
  cancelAgentTurn: (turnId) => ipcRenderer.invoke(IPC.cancelAgentTurn, turnId),
  onAgentText: (listener) => {
    // Pass only the payload: the IPC event object would expose ipcRenderer.
    const forward = (_event: IpcRendererEvent, text: AgentText) => listener(text)
    ipcRenderer.on(IPC.agentText, forward)
    return () => { ipcRenderer.removeListener(IPC.agentText, forward) }
  },
  inspectClaude: () => ipcRenderer.invoke(IPC.inspectClaude),
  openAgentSignIn: (agent) => ipcRenderer.invoke(IPC.openAgentSignIn, agent),
  chooseClaudeExecutable: () => ipcRenderer.invoke(IPC.chooseClaudeExecutable),
  saveDetectedClaudeExecutable: () => ipcRenderer.invoke(IPC.saveDetectedClaudeExecutable),
  startClaudeSession: (sessionId, request) => ipcRenderer.invoke(IPC.startClaudeSession, sessionId, request),
  writeClaudeSession: (sessionId, data) => ipcRenderer.invoke(IPC.writeClaudeSession, sessionId, data),
  resizeClaudeSession: (sessionId, cols, rows) => ipcRenderer.invoke(IPC.resizeClaudeSession, sessionId, cols, rows),
  endClaudeSession: (sessionId) => ipcRenderer.invoke(IPC.endClaudeSession, sessionId),
  onClaudeEvent: (listener) => {
    const forward = (_event: IpcRendererEvent, message: ClaudeEvent) => listener(message)
    ipcRenderer.on(IPC.claudeEvent, forward)
    return () => { ipcRenderer.removeListener(IPC.claudeEvent, forward) }
  },
  listRuns: (workspaceId) => ipcRenderer.invoke(IPC.listRuns, workspaceId),
  cancelRun: (runId) => ipcRenderer.invoke(IPC.cancelRun, runId),
  listPinnedSkills: () => ipcRenderer.invoke(IPC.listPinnedSkills),
  setSkillEnabled: (skill, enabled) => ipcRenderer.invoke(IPC.setSkillEnabled, skill, enabled),
  listInstalledSkills: () => ipcRenderer.invoke(IPC.listInstalledSkills),
  onRunUpdate: (listener) => {
    const forward = (_event: IpcRendererEvent, activity: RunActivity) => listener(activity)
    ipcRenderer.on(IPC.runUpdate, forward)
    return () => { ipcRenderer.removeListener(IPC.runUpdate, forward) }
  }
}

contextBridge.exposeInMainWorld('socialith', api)
