import type { McpTool } from './mcp'

/** Outcome of one Codex App Server call (ADR 0003). `ready` answers a check without a prompt. */
export type CodexTurnStatus =
  | 'completed'
  | 'ready'
  | 'failed'
  | 'cancelled'
  | 'timed_out'
  | 'authentication_required'
  | 'configuration_rejected'
  | 'unavailable'
  | 'protocol_error'

/** What the desktop reports for a turn: Codex statuses plus the checks main runs before starting one. */
export type AgentTurnStatus = CodexTurnStatus | 'declined' | 'not_configured' | 'busy'

export type AgentTurnRequest = {
  workspaceId: string
  /** Omit to check the executable and sign-in without starting a model turn. */
  prompt?: string
  /** MCP tools for this turn only. Main asks for native confirmation when the list is not empty. */
  tools: McpTool[]
  locale: 'en' | 'it'
}

/** Streamed assistant text for the turn the renderer started. */
export type AgentText = { turnId: string; delta: string }

export type AgentSettings = {
  /** Native Codex executable chosen by the operator, or null. */
  executable: string | null
  /** PowerShell command that signs in the dedicated Codex profile. */
  signInCommand: string | null
}
