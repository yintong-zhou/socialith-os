import type { McpAuditEvent, McpSettings, McpTool } from './mcp'

// The IPC allowlist (SECURITY.md §6): one channel per operation, listed only here.
// The preload exposes each one as a named function; main registers one validated handler per channel.
export const IPC = {
  openExternal: 'shell:open-external',
  inspectMcp: 'mcp:inspect',
  setMcpWorkspace: 'mcp:set-workspace',
  grantMcpClient: 'mcp:grant-client',
  revokeMcpClient: 'mcp:revoke-client',
  readMcpAudit: 'mcp:read-audit',
  createMcpWorkspace: 'mcp:create-workspace'
} as const

/** What the preload exposes on `window.socialith`. */
export type SocialithApi = {
  /** Opens an https URL in the default browser. Main rejects anything else. */
  openExternal: (url: string) => Promise<void>
  inspectMcp: () => Promise<McpSettings>
  setMcpWorkspace: (workspaceId: string | null) => Promise<McpSettings>
  grantMcpClient: (workspaceId: string, tools: McpTool[], locale: 'en' | 'it') => Promise<boolean>
  revokeMcpClient: (workspaceId: string, clientId: string) => Promise<void>
  readMcpAudit: (workspaceId: string) => Promise<McpAuditEvent[]>
  createMcpWorkspace: (name: string) => Promise<McpSettings>
}
