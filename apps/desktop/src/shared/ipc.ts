import type { AccountInput } from './accounts'
import type { RunActivity, RunOverview } from './activity'
import type { AppLockStatus, RemovePasswordResult, SetPasswordResult, SignOutResult, UnlockResult } from './app-lock'
import type { AgentSettings, AgentText, AgentTurnRequest, AgentTurnStatus, ClaudeEvent, ClaudeSessionRequest, ClaudeSettings, ClaudeStartStatus } from './agent'
import type { AiDefaults, AiDefaultsPatch } from './ai-defaults'
import type { CliProvider, OpenRouterModelsResult, ApiKeyStatus, SecretSaveResult } from './ai-provider'
import type { BrandCheck, BrandInput, BrandResearchResult, BrandReview } from './brand'
import type { Comparison, ComparisonResult } from './competitors'
import type { NicheBrief, NicheBriefInput, NicheDecision, NicheSide, NicheSuggestionRequest, NicheSuggestionResult } from './niche'
import type { GenerateFieldsRequest, GenerateFieldsResult, ModelListResult } from './content-fields'
import type { GenerateImageRequest, GenerateImageResult } from './image-generation'
import type { LogAdvicePreviewResult, LogAdviceRequest, LogAdviceResult } from './log-advice'
import type { LogReadResult } from './logs'
import type { McpAuditEvent, McpSettings, McpTool } from './mcp'
import type { EditorialDecision, EditorialDetail, EditorialDraftRef, EditorialEntry, EditorialPlan, EditorialReviewRef } from './editorial'
import type { PublicationInput, PublicationLibrary, SnapshotInput } from './publications'
import type { PlanSlot, PlanSlotInput, ProposeWeekRequest, ProposeWeekResult } from './plan'
import type { LocalProfile } from './profile'
import type { AddReelsResult, CollectedReel, ReelInput, UpdateReelResult } from './reels'
import type { AddIdeaResult, IdeaInput, IdeaStatus, ProposeIdeasRequest, ProposeIdeasResult, ResearchIdea } from './research'
import type { GenerateScenesRequest, GenerateScenesResult } from './scenes'
import type { InstalledSkills, PinnedSource, SkillRef } from './skills'
import type { DraftFields, MediaPreview, StudioAsset, StudioDraft, StudioLibrary, StudioResult, StudioTemplate, StudioVersion, StudioWorkspace, TemplateInput } from './studio'
import type { StudioRenderInput } from './studio-render'
import type { CreateVoiceRequest, CreateVoiceResult, ListVoicesResult } from './voice'

// The IPC allowlist (SECURITY.md §6): one channel per operation, listed only here.
// The preload exposes each one as a named function; main registers one validated handler per channel.
export const IPC = {
  openExternal: 'shell:open-external',
  appLockStatus: 'lock:status',
  signOut: 'lock:sign-out',
  unlockApp: 'lock:unlock',
  setAppPassword: 'lock:set-password',
  removeAppPassword: 'lock:remove-password',
  readProfile: 'profile:read',
  createProfile: 'profile:create',
  updateProfile: 'profile:update',
  inspectMcp: 'mcp:inspect',
  setMcpWorkspace: 'mcp:set-workspace',
  grantMcpClient: 'mcp:grant-client',
  revokeMcpClient: 'mcp:revoke-client',
  readMcpAudit: 'mcp:read-audit',
  createMcpWorkspace: 'mcp:create-workspace',
  listStudioWorkspaces: 'studio:list-workspaces',
  createStudioWorkspace: 'studio:create-workspace',
  renameWorkspace: 'workspaces:rename',
  deleteWorkspace: 'workspaces:delete',
  saveAccount: 'workspaces:save-account',
  removeAccount: 'workspaces:remove-account',
  readStudioLibrary: 'studio:read-library',
  readStudioVersions: 'studio:read-versions',
  saveStudioDraft: 'studio:save-draft',
  saveStudioTemplate: 'studio:save-template',
  importStudioAsset: 'studio:import-asset',
  renderStudioMedia: 'studio:render-media',
  readStudioPreview: 'studio:read-preview',
  exportStudioPackage: 'studio:export-package',
  listGenerationModels: 'studio:list-generation-models',
  generateContentFields: 'studio:generate-fields',
  generateScenes: 'studio:generate-scenes',
  generateImage: 'studio:generate-image',
  listEditorialCalendar: 'editorial:list-calendar',
  readEditorialDetail: 'editorial:read-detail',
  submitEditorialReview: 'editorial:submit-review',
  decideEditorialReview: 'editorial:decide-review',
  exportApprovedPackage: 'editorial:export-approved-package',
  copyApprovedCaption: 'editorial:copy-caption',
  archiveDraft: 'editorial:archive-draft',
  listArchivedDrafts: 'editorial:list-archived',
  restoreDraft: 'editorial:restore-draft',
  listPlanSlots: 'plan:list-slots',
  savePlanSlot: 'plan:save-slot',
  deletePlanSlot: 'plan:delete-slot',
  proposeWeek: 'plan:propose-week',
  listPublications: 'publications:list',
  recordPublication: 'publications:record',
  removePublication: 'publications:remove',
  setPublicationBoosted: 'publications:set-boosted',
  setPublicationAccount: 'publications:set-account',
  saveMetricSnapshot: 'publications:save-snapshot',
  listResearchIdeas: 'research:list-ideas',
  listComparisons: 'research:list-comparisons',
  researchCompetitors: 'research:find-competitors',
  proposeIdeas: 'research:propose-ideas',
  checkIdeaSources: 'research:check-idea-sources',
  addResearchIdea: 'research:add-idea',
  setResearchIdeaStatus: 'research:set-idea-status',
  listReels: 'research:list-reels',
  addReels: 'research:add-reels',
  updateReel: 'research:update-reel',
  deleteReel: 'research:delete-reel',
  deleteAccountReels: 'research:delete-account-reels',
  listBrandChecks: 'brand:list-checks',
  researchBrand: 'brand:research',
  saveBrandReview: 'brand:save-review',
  getNicheBrief: 'strategy:get-brief',
  saveNicheBrief: 'strategy:save-brief',
  setNicheDecision: 'strategy:set-decision',
  compareNiches: 'strategy:compare',
  suggestNicheBrief: 'strategy:suggest',
  cancelNicheSuggestion: 'strategy:cancel-suggestion',
  inspectOpenRouter: 'openrouter:inspect',
  setOpenRouterKey: 'openrouter:set-key',
  clearOpenRouterKey: 'openrouter:clear-key',
  listOpenRouterModels: 'openrouter:list-models',
  inspectElevenLabs: 'elevenlabs:inspect',
  setElevenLabsKey: 'elevenlabs:set-key',
  clearElevenLabsKey: 'elevenlabs:clear-key',
  listVoices: 'voice:list',
  createVoice: 'voice:create',
  readAiDefaults: 'ai-defaults:read',
  saveAiDefaults: 'ai-defaults:save',
  readLogs: 'logs:read',
  previewLogAdvice: 'logs:preview-advice',
  requestLogAdvice: 'logs:request-advice',
  cancelLogAdvice: 'logs:cancel-advice',
  inspectAgent: 'agent:inspect',
  chooseCodexExecutable: 'agent:choose-codex-executable',
  saveDetectedCodexExecutable: 'agent:save-detected-codex-executable',
  startAgentTurn: 'agent:start-turn',
  cancelAgentTurn: 'agent:cancel-turn',
  /** Main to renderer only: streamed text for a turn. */
  agentText: 'agent:text',
  inspectClaude: 'claude:inspect',
  openAgentSignIn: 'agent:open-sign-in',
  chooseClaudeExecutable: 'claude:choose-executable',
  saveDetectedClaudeExecutable: 'claude:save-detected-executable',
  startClaudeSession: 'claude:start',
  writeClaudeSession: 'claude:write',
  resizeClaudeSession: 'claude:resize',
  endClaudeSession: 'claude:end',
  /** Main to renderer only: terminal output and session end. */
  claudeEvent: 'claude:event',
  listRuns: 'runs:list',
  cancelRun: 'runs:cancel',
  listPinnedSkills: 'skills:list-pinned',
  setSkillEnabled: 'skills:set-enabled',
  listInstalledSkills: 'skills:list-installed',
  /** Main to renderer only: the state of one run after each change. */
  runUpdate: 'runs:update'
} as const

/** What the preload exposes on `window.socialith`. */
export type SocialithApi = {
  /** Opens an https URL in the default browser. Main rejects anything else. */
  openExternal: (url: string) => Promise<void>
  appLockStatus: () => Promise<AppLockStatus>
  signOut: () => Promise<SignOutResult>
  unlockApp: (password: string) => Promise<UnlockResult>
  /** `current` is null only when no password is set yet. */
  setAppPassword: (current: string | null, next: string) => Promise<SetPasswordResult>
  removeAppPassword: (current: string) => Promise<RemovePasswordResult>
  readProfile: () => Promise<LocalProfile | null>
  createProfile: (displayName: string) => Promise<LocalProfile>
  updateProfile: (displayName: string) => Promise<LocalProfile>
  inspectMcp: () => Promise<McpSettings>
  setMcpWorkspace: (workspaceId: string | null) => Promise<McpSettings>
  grantMcpClient: (workspaceId: string, tools: McpTool[], locale: 'en' | 'it') => Promise<boolean>
  revokeMcpClient: (workspaceId: string, clientId: string) => Promise<void>
  readMcpAudit: (workspaceId: string) => Promise<McpAuditEvent[]>
  createMcpWorkspace: (name: string) => Promise<McpSettings>
  listStudioWorkspaces: () => Promise<StudioWorkspace[]>
  createStudioWorkspace: (name: string) => Promise<StudioWorkspace>
  /** The workspace changes below return the new list. */
  renameWorkspace: (workspaceId: string, name: string) => Promise<StudioResult<StudioWorkspace[]>>
  /** Main asks for confirmation in a native dialog. Null when the operator declines. */
  deleteWorkspace: (workspaceId: string, locale: 'en' | 'it') => Promise<StudioResult<StudioWorkspace[] | null>>
  /** Adds an account when `accountId` is null. It only names the account: no credentials, no connection. */
  saveAccount: (workspaceId: string, accountId: string | null, input: AccountInput) => Promise<StudioResult<StudioWorkspace[]>>
  removeAccount: (workspaceId: string, accountId: string) => Promise<StudioResult<StudioWorkspace[]>>
  readStudioLibrary: (workspaceId: string) => Promise<StudioResult<StudioLibrary>>
  readStudioVersions: (workspaceId: string, draftId: string) => Promise<StudioResult<StudioVersion[]>>
  /** `ideaId` and `slotId` belong to the first save only: they link the new draft to its idea and its plan slot. */
  saveStudioDraft: (
    workspaceId: string, draft: { id: string; versionId: string } | null, fields: DraftFields, ideaId?: string, slotId?: string
  ) => Promise<StudioResult<StudioDraft>>
  saveStudioTemplate: (workspaceId: string, input: TemplateInput) => Promise<StudioResult<StudioTemplate>>
  importStudioAsset: (workspaceId: string) => Promise<StudioResult<StudioAsset | null>>
  /** `runId` names the render in onRunUpdate and cancelRun. */
  renderStudioMedia: (runId: string, workspaceId: string, input: StudioRenderInput) => Promise<StudioResult<StudioAsset[]>>
  readStudioPreview: (workspaceId: string, assetId: string) => Promise<StudioResult<MediaPreview>>
  exportStudioPackage: (workspaceId: string, draftId: string, versionId: string) => Promise<StudioResult<{ folder: string } | null>>
  /** Codex or Claude Code sign-in check that also lists models. Cancel with cancelAgentTurn. */
  listGenerationModels: (turnId: string, workspaceId: string, provider: CliProvider, locale: 'en' | 'it') => Promise<ModelListResult>
  /** Returns suggestions only: nothing is saved, approved or published. Cancel with cancelAgentTurn. */
  generateContentFields: (turnId: string, workspaceId: string, request: GenerateFieldsRequest, locale: 'en' | 'it') => Promise<GenerateFieldsResult>
  /** Text for the render form, and a script when asked. Suggestions only. Cancel with cancelAgentTurn. */
  generateScenes: (turnId: string, workspaceId: string, request: GenerateScenesRequest, locale: 'en' | 'it') => Promise<GenerateScenesResult>
  /** Saves the image in the asset library and nowhere else. Codex only. Cancel with cancelAgentTurn. */
  generateImage: (turnId: string, workspaceId: string, request: GenerateImageRequest, locale: 'en' | 'it') => Promise<GenerateImageResult>
  listEditorialCalendar: (workspaceId: string) => Promise<StudioResult<EditorialEntry[]>>
  readEditorialDetail: (workspaceId: string, draftId: string) => Promise<StudioResult<EditorialDetail>>
  submitEditorialReview: (workspaceId: string, ref: EditorialDraftRef, plan: EditorialPlan, accountId: string | null) => Promise<StudioResult<EditorialDetail>>
  decideEditorialReview: (
    workspaceId: string, ref: EditorialReviewRef, decision: EditorialDecision, locale: 'en' | 'it'
  ) => Promise<StudioResult<EditorialDetail | null>>
  exportApprovedPackage: (workspaceId: string, ref: EditorialReviewRef) => Promise<StudioResult<{ folder: string } | null>>
  /** Main writes the clipboard. Refused without a current approval, like the export. */
  copyApprovedCaption: (workspaceId: string, ref: EditorialReviewRef) => Promise<StudioResult<true>>
  /** Hides the draft and deletes nothing: restoreDraft brings it back. */
  archiveDraft: (workspaceId: string, draftId: string) => Promise<StudioResult<true>>
  /** The last archived first. An MCP client can archive too; only the operator restores. */
  listArchivedDrafts: (workspaceId: string) => Promise<StudioResult<StudioDraft[]>>
  /** Versions, reviews and approval come back as they were. */
  restoreDraft: (workspaceId: string, draftId: string) => Promise<StudioResult<EditorialDetail>>
  listPlanSlots: (workspaceId: string) => Promise<StudioResult<PlanSlot[]>>
  /** Adds a slot when `slotId` is null. A slot is a plan: it approves and publishes nothing. */
  savePlanSlot: (workspaceId: string, slotId: string | null, input: PlanSlotInput) => Promise<StudioResult<PlanSlot>>
  /** Refused once the slot has a draft. */
  /** False when the operator declines the confirmation. */
  deletePlanSlot: (workspaceId: string, slotId: string, locale: 'en' | 'it') => Promise<StudioResult<boolean>>
  /** Returns slots to check and save one by one with savePlanSlot: it saves nothing. Cancel with cancelAgentTurn. */
  proposeWeek: (turnId: string, workspaceId: string, request: ProposeWeekRequest, locale: 'en' | 'it') => Promise<ProposeWeekResult>
  listPublications: (workspaceId: string) => Promise<StudioResult<PublicationLibrary>>
  /** Records a post the operator already published by hand. Publishes nothing and never fetches the permalink. */
  recordPublication: (workspaceId: string, input: PublicationInput) => Promise<StudioResult<PublicationLibrary>>
  /** Only while the post has no metrics: for a record entered by mistake. */
  removePublication: (workspaceId: string, publicationId: string) => Promise<StudioResult<PublicationLibrary>>
  setPublicationBoosted: (workspaceId: string, publicationId: string, boosted: boolean) => Promise<StudioResult<PublicationLibrary>>
  /** Null leaves the post without an account. */
  setPublicationAccount: (workspaceId: string, publicationId: string, accountId: string | null) => Promise<StudioResult<PublicationLibrary>>
  /** Saving the same window again is a correction: the earlier values are kept. */
  saveMetricSnapshot: (workspaceId: string, input: SnapshotInput) => Promise<StudioResult<PublicationLibrary>>
  listResearchIdeas: (workspaceId: string) => Promise<ResearchIdea[]>
  listComparisons: (workspaceId: string) => Promise<Comparison[]>
  researchCompetitors: (turnId: string, workspaceId: string, niche: string, locale: 'en' | 'it') => Promise<ComparisonResult>
  /** Main reads the brief, the existing ideas, the rows of the comparison and the picked Reels itself. Nothing is saved. */
  proposeIdeas: (turnId: string, workspaceId: string, request: ProposeIdeasRequest, locale: 'en' | 'it') => Promise<ProposeIdeasResult>
  /**
   * Asks the sites of the sources of a completed `proposeIdeas` run whether the pages exist, and returns the addresses of those that do not.
   * It works once, and only for the last run of the workspace. Main knows the addresses: they are never an argument.
   */
  checkIdeaSources: (workspaceId: string, turnId: string) => Promise<string[]>
  addResearchIdea: (workspaceId: string, idea: IdeaInput) => Promise<AddIdeaResult>
  setResearchIdeaStatus: (workspaceId: string, ideaId: string, status: IdeaStatus) => Promise<ResearchIdea>
  /** Reels the operator collected by hand, newest first. Every change returns the new list. */
  listReels: (workspaceId: string) => Promise<CollectedReel[]>
  /** All or nothing, except a Reel the workspace already has: it is left out and not counted in `added`. */
  addReels: (workspaceId: string, reels: ReelInput[]) => Promise<AddReelsResult>
  updateReel: (workspaceId: string, reelId: string, reel: ReelInput) => Promise<UpdateReelResult>
  deleteReel: (workspaceId: string, reelId: string) => Promise<CollectedReel[]>
  deleteAccountReels: (workspaceId: string, account: string) => Promise<CollectedReel[]>
  /** Brand research belongs to the local profile: these three calls take no workspace. */
  listBrandChecks: () => Promise<BrandCheck[]>
  researchBrand: (turnId: string, input: BrandInput, locale: 'en' | 'it') => Promise<BrandResearchResult>
  /** Operator only: no AI or MCP path sets the lookups or the decision. */
  saveBrandReview: (checkId: string, review: BrandReview) => Promise<BrandCheck>
  getNicheBrief: (workspaceId: string) => Promise<NicheBrief | null>
  /** Changing the content or the linked comparison resets a go/no-go decision. */
  saveNicheBrief: (workspaceId: string, input: NicheBriefInput) => Promise<NicheBrief>
  /** Operator only: no AI or MCP path sets the decision. */
  setNicheDecision: (workspaceId: string, input: { decision: NicheDecision; note: string }) => Promise<NicheBrief>
  compareNiches: (workspaceIdA: string, workspaceIdB: string) => Promise<[NicheSide, NicheSide]>
  /** Suggestions only, nothing is saved. Main confirms paid OpenRouter calls in a native dialog. */
  suggestNicheBrief: (requestId: string, workspaceId: string, request: NicheSuggestionRequest, locale: 'en' | 'it') => Promise<NicheSuggestionResult>
  cancelNicheSuggestion: (requestId: string) => Promise<void>
  inspectOpenRouter: () => Promise<ApiKeyStatus>
  /** Set-only: main never returns the key (ADR 0006). */
  setOpenRouterKey: (key: string) => Promise<ApiKeyStatus & { saved: SecretSaveResult }>
  clearOpenRouterKey: () => Promise<ApiKeyStatus>
  listOpenRouterModels: () => Promise<OpenRouterModelsResult>
  inspectElevenLabs: () => Promise<ApiKeyStatus>
  /** Set-only: main never returns the key (ADR 0010). */
  setElevenLabsKey: (key: string) => Promise<ApiKeyStatus & { saved: SecretSaveResult }>
  clearElevenLabsKey: () => Promise<ApiKeyStatus>
  /** Voices of the operator's own account. Free, and no text is sent. */
  listVoices: (workspaceId: string) => Promise<ListVoicesResult>
  /** Paid. Main confirms it in its own window, unless the workspace already has this recording. */
  createVoice: (runId: string, workspaceId: string, request: CreateVoiceRequest, locale: 'en' | 'it') => Promise<CreateVoiceResult>
  readAiDefaults: () => Promise<AiDefaults>
  /** Changes only the providers and sections present and returns everything saved. Null resets one. Main refuses a provider the section does not support. */
  saveAiDefaults: (patch: AiDefaultsPatch) => Promise<AiDefaults>
  /** Newest first, event codes only. `unreadable` tells a broken log from an empty one. */
  readLogs: () => Promise<LogReadResult>
  /** The exact text a request for these entries would send. Sends nothing. */
  previewLogAdvice: (request: LogAdviceRequest, locale: 'en' | 'it') => Promise<LogAdvicePreviewResult>
  /**
   * `token` comes from the preview shown to the user. Main rebuilds the text and sends nothing if it differs.
   * Main confirms paid OpenRouter calls in a native dialog. Codex needs a workspace. Nothing is saved.
   */
  requestLogAdvice: (
    requestId: string, workspaceId: string | null, request: LogAdviceRequest, token: string, locale: 'en' | 'it'
  ) => Promise<LogAdviceResult>
  cancelLogAdvice: (requestId: string) => Promise<void>
  inspectAgent: () => Promise<AgentSettings>
  /** Opens a native file dialog in main. The renderer never supplies the path. */
  chooseCodexExecutable: () => Promise<AgentSettings>
  /** Main runs discovery again and saves what it finds. The renderer never supplies the path. */
  saveDetectedCodexExecutable: () => Promise<AgentSettings>
  /** Resolves when the turn ends. Text arrives through onAgentText meanwhile. */
  startAgentTurn: (turnId: string, request: AgentTurnRequest) => Promise<AgentTurnStatus>
  cancelAgentTurn: (turnId: string) => Promise<void>
  /** Returns the unsubscribe function. */
  onAgentText: (listener: (text: AgentText) => void) => () => void
  inspectClaude: () => Promise<ClaudeSettings>
  /** Opens the official CLI sign-in in a PowerShell window. False when nothing could open (no executable, not Windows). */
  openAgentSignIn: (agent: 'codex' | 'claude') => Promise<boolean>
  /** Opens a native file dialog in main. The renderer never supplies the path. */
  chooseClaudeExecutable: () => Promise<ClaudeSettings>
  /** Main runs discovery again and saves what it finds. The renderer never supplies the path. */
  saveDetectedClaudeExecutable: () => Promise<ClaudeSettings>
  /** Resolves once the process is running or refused. Output arrives through onClaudeEvent. */
  startClaudeSession: (sessionId: string, request: ClaudeSessionRequest) => Promise<ClaudeStartStatus>
  /** The user's keystrokes only (ADR 0005). */
  writeClaudeSession: (sessionId: string, data: string) => Promise<void>
  resizeClaudeSession: (sessionId: string, cols: number, rows: number) => Promise<void>
  endClaudeSession: (sessionId: string) => Promise<void>
  /** Returns the unsubscribe function. */
  onClaudeEvent: (listener: (event: ClaudeEvent) => void) => () => void
  /** Everything that runs, plus the recent history of the workspace and of the local profile. */
  listRuns: (workspaceId: string | null) => Promise<RunOverview>
  /** Works for every AI run and render, by the id the renderer gave it. */
  cancelRun: (runId: string) => Promise<void>
  /** The pinned registry, with the check against the audited files and the operator's switches. */
  listPinnedSkills: () => Promise<PinnedSource[]>
  /** For every workspace. A skill that is off gives no AI its instructions or rules. */
  setSkillEnabled: (skill: SkillRef, enabled: boolean) => Promise<void>
  /** Names and descriptions from the fixed skill folders of the usual Claude and Codex profiles. Read-only, never sent or stored. */
  listInstalledSkills: () => Promise<InstalledSkills>
  /** Returns the unsubscribe function. */
  onRunUpdate: (listener: (activity: RunActivity) => void) => () => void
}
