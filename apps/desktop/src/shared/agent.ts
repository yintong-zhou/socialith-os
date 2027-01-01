import type { McpTool } from './mcp'

/** Outcome of one Codex App Server (ADR 0003) or Claude Code (ADR 0007) call. `ready` answers a check without a prompt. */
export type CodexTurnStatus =
  | 'completed'
  | 'ready'
  | 'failed'
  | 'cancelled'
  | 'timed_out'
  | 'authentication_required'
  | 'configuration_rejected'
  | 'model_unavailable'
  /** The plan's usage limit is reached. Codex reports it as such only for images. */
  | 'rate_limited'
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

/** Sign-in state of a CLI profile, read without a model call. `plan` is the subscription tier, never an email or token. */
export type AgentAccount = { status: 'ready' | 'authentication_required' | 'unavailable'; plan: string | null }

/** What both agent cards show about sign-in. */
export type AgentAccounts = {
  /** The SocialithOS profile. Null before an executable is chosen. */
  account: AgentAccount | null
  /** The user's usual CLI profile, shown for information only. SocialithOS never runs sessions on it. */
  usual: AgentAccount | null
}

export type AgentSettings = AgentAccounts & {
  /** Native Codex executable chosen by the operator, or null. */
  executable: string | null
  /** PowerShell command that signs in the dedicated Codex profile. */
  signInCommand: string | null
  /** Executable found on PATH or in the installer's folder while none is chosen. Saved only when the user asks. */
  detected: string | null
}

/** Claude Code setup. Terminal sessions (ADR 0005) stay off in packaged builds unless the owner enables them. */
export type ClaudeSettings = AgentAccounts & {
  /** Native Claude Code executable chosen by the operator, or null. */
  executable: string | null
  /** PowerShell command that signs in the dedicated Claude profile with the user's subscription. */
  signInCommand: string | null
  /** Executable found on PATH or in the installer's folder while none is chosen. Saved only when the user asks. */
  detected: string | null
}

export type ClaudeStartStatus = 'started' | 'cancelled' | 'not_configured' | 'authentication_required' | 'declined' | 'busy' | 'unavailable'

export type ClaudeSessionRequest = {
  workspaceId: string
  /** MCP tools for the whole session. Main asks for native confirmation when the list is not empty. */
  tools: McpTool[]
  /** Continue the workspace's most recent Claude Code conversation. */
  resume: boolean
  /** The app's theme, so Claude Code uses its matching ANSI-only theme. */
  dark: boolean
  cols: number
  rows: number
  locale: 'en' | 'it'
}

/** Main to renderer: terminal output, or the session's end when `exitCode` is present. */
export type ClaudeEvent = { sessionId: string; data: string } | { sessionId: string; exitCode: number | null }
