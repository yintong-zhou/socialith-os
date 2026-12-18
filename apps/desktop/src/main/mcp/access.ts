import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { MCP_TOOLS, type McpClient, type McpTool } from '../../shared/mcp'
import { agentAuditEvents } from '../storage/schema'
import type { Database } from '../storage/store'

export const BEARER_CREDENTIAL = /^[A-Za-z0-9._~+/-]{32,}=*$/
export const mcpTool = z.enum(MCP_TOOLS)
const CLIENT_LIFETIME_MS = 60 * 60 * 1000
const digest = (token: string): Buffer => createHash('sha256').update(token).digest()

export interface McpPrincipal {
  id: string
  tools: readonly McpTool[]
  expiresAt?: number
  isActive?: () => boolean
}

type AuditOperation = McpTool | 'unknown_tool' | 'unknown_resource' | 'grant_client' | 'revoke_client'
type AuditOutcome = typeof agentAuditEvents.$inferInsert.outcome

export function auditAgent(
  db: Pick<Database, 'insert'>,
  workspaceId: string,
  actorId: string,
  operation: AuditOperation,
  outcome: AuditOutcome,
  targetId?: string
): void {
  db.insert(agentAuditEvents).values({ workspaceId, actorType: 'agent', actorId, operation, outcome, targetId }).run()
}

export function createMcpAccess(environmentToken?: string, environmentTools: readonly McpTool[] = []) {
  const environmentHash = environmentToken === undefined ? undefined : digest(environmentToken)
  const clients = new Map<string, { client: McpClient; hash: Buffer }>()

  function grant(tools: readonly McpTool[]) {
    for (const [id, entry] of clients) {
      if (entry.client.expiresAt <= Date.now()) clients.delete(id)
    }
    const client = { id: randomUUID(), tools: [...tools], expiresAt: Date.now() + CLIENT_LIFETIME_MS }
    const token = client.id + '.' + randomBytes(32).toString('base64url')
    clients.set(client.id, { client, hash: digest(token) })
    return { client, token }
  }

  function authenticate(token: string): McpPrincipal | undefined {
    if (!BEARER_CREDENTIAL.test(token)) return
    const hash = digest(token)
    if (environmentHash && timingSafeEqual(hash, environmentHash)) return { id: 'environment', tools: environmentTools }
    const entry = clients.get(token.split('.', 1)[0]!)
    if (entry && entry.client.expiresAt > Date.now() && timingSafeEqual(hash, entry.hash)) return entry.client
  }

  return {
    authenticate,
    grant,
    revoke: (id: string) => clients.delete(id),
    list: () => [...clients.values()].map(({ client }) => client).filter(({ expiresAt }) => expiresAt > Date.now()),
    clear: () => clients.clear()
  }
}
