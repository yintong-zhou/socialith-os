export const MCP_TOOLS = [
  'get_workspace',
  'list_assets',
  'list_drafts',
  'get_draft',
  'get_niche_brief',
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
export type McpWorkspace = { id: string; name: string }
export type McpListener = { workspaceId: string; port: number; clients: McpClient[]; environmentToken: boolean }
export type McpSettings = { workspaces: McpWorkspace[]; listener: McpListener | null }
export type McpAuditEvent = {
  id: string
  actorType: 'agent' | 'human'
  actorId: string
  operation: string
  outcome: 'succeeded' | 'denied' | 'failed'
  createdAt: number
}
