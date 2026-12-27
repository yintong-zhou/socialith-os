import type { StudioWorkspace } from './studio'

export const MCP_TOOLS = [
  'get_workspace',
  'list_assets',
  'list_drafts',
  'get_draft',
  'get_niche_brief',
  'list_publications',
  'get_performance',
  'get_skill_instructions',
  'lint_caption',
  'score_hooks',
  'time_script',
  'humanize_text',
  'check_writing',
  'create_draft',
  'update_draft',
  'archive_draft',
  'update_niche_brief'
] as const

export type McpTool = (typeof MCP_TOOLS)[number]

export type McpClient = { id: string; tools: McpTool[]; expiresAt: number }

export type McpListener = { workspaceId: string; port: number; clients: McpClient[]; environmentToken: boolean }
export type McpSettings = { workspaces: StudioWorkspace[]; listener: McpListener | null }
export type McpAuditEvent = {
  id: string
  actorType: 'agent' | 'human'
  actorId: string
  operation: string
  outcome: 'succeeded' | 'denied' | 'failed'
  createdAt: number
  /** Current caption of the draft that the call wrote. Null when the event names no draft of the workspace. */
  draftCaption: string | null
}
