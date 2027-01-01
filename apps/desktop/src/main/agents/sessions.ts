import type { AgentTurnRequest, AgentTurnStatus, CodexTurnStatus } from '../../shared/agent'
import type { McpTool } from '../../shared/mcp'
import type { CliProvider } from '../../shared/ai-provider'
import type { CodexModel } from '../../shared/content-fields'
import { logProviderOutcome } from '../services/app-log'
import type { ImageTurn, StructuredTurn } from './codex-protocol'
import type { ReportStep } from '../../shared/activity'

export type CodexSettings = { executable: string; codexHome: string }
/** Main-only: a feature of the local profile runs without a workspace, and then without MCP tools. The renderer always sends one. */
export type TurnRequest = Omit<AgentTurnRequest, 'workspaceId'> & { workspaceId?: string }
/** An image the model looks at. Main-only, and never logged: it can be an unpublished draft. */
export type PromptImage = { mime: 'image/jpeg'; base64: string }
export type TurnInput = {
  workspaceId?: string; prompt?: string; images?: PromptImage[]; mcpTools: McpTool[]; model?: string; effort?: string; timeoutMs?: number
}
export type TurnObserver = { onText: (delta: string) => void; signal: AbortSignal; structured?: StructuredTurn; image?: ImageTurn; onModels?: (models: CodexModel[]) => void; onStep?: ReportStep }
/** Options for main-process features that run their own turns. The renderer's chat never sets them. */
export type TurnOptions = {
  /** Omitted means Codex. Features pass the provider of the operator's choice. */
  provider?: CliProvider
  onStep?: ReportStep
  structured?: StructuredTurn
  /** Codex only: Claude Code makes no images and would answer with text. */
  image?: ImageTurn
  model?: string; effort?: string; onModels?: (models: CodexModel[]) => void
  /** Sent with the prompt. Read once the turn holds its slot, so that a cancel meanwhile stops it and a busy one reads nothing. */
  images?: () => Promise<PromptImage[]>
}

interface Dependencies<Settings> {
  /** The CLI this slot runs. Failures are logged under its name. */
  provider?: CliProvider
  /** The operator's executable and the app's dedicated profile, or null before setup. */
  settings: () => Promise<Settings | null>
  /** Native confirmation in main. The renderer's tool selection alone never grants access. */
  confirmTools: (request: AgentTurnRequest) => Promise<boolean>
  runTurn: (settings: Settings, input: TurnInput, observer: TurnObserver) => Promise<CodexTurnStatus>
}

/**
 * Desktop entry point for the turns of one CLI (YIN-46, ADR 0003, ADR 0007). One turn at a time; the renderer names it so it can
 * match streamed text and cancel it. Transcripts stay in the renderer's memory and are never stored.
 */
export function createAgentSessions<Settings = CodexSettings>({ provider = 'codex', settings, confirmTools, runTurn }: Dependencies<Settings>) {
  let active: { id: string; controller: AbortController } | undefined

  async function run(
    turnId: string, request: TurnRequest, onText: (delta: string) => void,
    { structured, image, model, effort, onModels, onStep, images: readImages }: TurnOptions
  ): Promise<AgentTurnStatus> {
    if (active) return 'busy'
    const controller = new AbortController()
    active = { id: turnId, controller }
    try {
      onStep?.('starting')
      const saved = await settings()
      if (controller.signal.aborted) return 'cancelled'
      if (!saved) return 'not_configured'
      const { workspaceId } = request
      const tools = request.prompt === undefined ? [] : request.tools
      if (tools.length > 0) {
        // MCP access is always scoped to one workspace.
        if (workspaceId === undefined) return 'configuration_rejected'
        const allowed = await confirmTools({ ...request, workspaceId, tools })
        if (controller.signal.aborted) return 'cancelled'
        if (!allowed) return 'declined'
      }
      if (readImages) onStep?.('readingImages')
      const images = await readImages?.()
      if (controller.signal.aborted) return 'cancelled'
      if (readImages) onStep?.('starting')
      const result = await runTurn(saved, {
        workspaceId, prompt: request.prompt, mcpTools: tools,
        ...(images?.length && { images }), ...(model && { model }), ...(effort && { effort }), ...((structured || image) && { timeoutMs: 300_000 })
      }, { onText, signal: controller.signal, structured, image, onModels, onStep })
      return controller.signal.aborted ? 'cancelled' : result
    } finally {
      active = undefined
    }
  }

  return {
    async start(turnId: string, request: TurnRequest, onText: (delta: string) => void, options: TurnOptions = {}): Promise<AgentTurnStatus> {
      const status = await run(turnId, request, onText, options)
      logProviderOutcome(provider, status, options.onModels ? 'provider_models_failed' : 'provider_run_failed')
      return status
    },
    cancel(turnId: string): void {
      if (active?.id === turnId) active.controller.abort()
    }
  }
}
