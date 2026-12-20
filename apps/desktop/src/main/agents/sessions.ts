import type { AgentTurnRequest, AgentTurnStatus, CodexTurnStatus } from '../../shared/agent'
import type { McpTool } from '../../shared/mcp'

export type CodexSettings = { executable: string; codexHome: string }
type TurnInput = { workspaceId: string; prompt?: string; mcpTools: McpTool[] }
type Observer = { onText: (delta: string) => void; signal: AbortSignal }

interface Dependencies {
  /** The operator's Codex executable and the app's dedicated Codex home, or null before setup. */
  settings: () => Promise<CodexSettings | null>
  /** Native confirmation in main. The renderer's tool selection alone never grants access. */
  confirmTools: (request: AgentTurnRequest) => Promise<boolean>
  runTurn: (settings: CodexSettings, input: TurnInput, observer: Observer) => Promise<CodexTurnStatus>
}

/**
 * Desktop entry point for Codex turns (YIN-46, ADR 0003). One turn at a time; the renderer names it so it can
 * match streamed text and cancel it. Transcripts stay in the renderer's memory and are never stored.
 */
export function createAgentSessions({ settings, confirmTools, runTurn }: Dependencies) {
  let active: { id: string; controller: AbortController } | undefined

  async function start(turnId: string, request: AgentTurnRequest, onText: (delta: string) => void): Promise<AgentTurnStatus> {
    if (active) return 'busy'
    const controller = new AbortController()
    active = { id: turnId, controller }
    try {
      const codex = await settings()
      if (!codex) return 'not_configured'
      const tools = request.prompt === undefined ? [] : request.tools
      if (tools.length > 0 && !(await confirmTools({ ...request, tools }))) return 'declined'
      if (controller.signal.aborted) return 'cancelled'
      return await runTurn(codex, { workspaceId: request.workspaceId, prompt: request.prompt, mcpTools: tools },
        { onText, signal: controller.signal })
    } finally {
      active = undefined
    }
  }

  return {
    start,
    cancel(turnId: string): void {
      if (active?.id === turnId) active.controller.abort()
    }
  }
}
