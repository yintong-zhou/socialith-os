import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  createMcpHandler,
  localhostAllowedHostnames,
  validateHostHeader,
  type McpHttpHandler
} from '@modelcontextprotocol/server'
import type { McpTool } from '../../shared/mcp'
import { errorDetails, logEvent } from '../services/app-log'
import { getWorkspace } from '../services/drafts'
import { agentAuditEvents } from '../storage/schema'
import type { Store } from '../storage/store'
import { BEARER_CREDENTIAL, createMcpAccess, mcpTool, type McpPrincipal } from './access'
import { createMcpServer } from './server'

const LOOPBACK = '127.0.0.1'
const ENDPOINT = '/mcp'
export const DEFAULT_MCP_PORT = 47821
const MAX_BODY_BYTES = 1024 * 1024
const ALLOWED_HOSTS = localhostAllowedHostnames()

export class McpStartupError extends Error {}

export function readMcpConfig(env: NodeJS.ProcessEnv) {
  const workspaceName = env['SOCIALITH_MCP_WORKSPACE']
  if (!workspaceName) return undefined

  const token = env['SOCIALITH_MCP_TOKEN']
  if (!token || !BEARER_CREDENTIAL.test(token)) {
    throw new McpStartupError('SOCIALITH_MCP_TOKEN must contain at least 32 valid bearer characters')
  }

  const portSetting = env['SOCIALITH_MCP_PORT']
  const port = portSetting === undefined ? DEFAULT_MCP_PORT : Number(portSetting)
  if ((portSetting !== undefined && !/^\d+$/.test(portSetting)) || port < 1 || port > 65535) {
    throw new McpStartupError('SOCIALITH_MCP_PORT must be an integer from 1 to 65535')
  }
  const tools: McpTool[] = []
  for (const name of env['SOCIALITH_MCP_TOOLS']?.split(',') ?? []) {
    if (!name.trim()) continue
    const tool = mcpTool.safeParse(name.trim())
    if (!tool.success) throw new McpStartupError('SOCIALITH_MCP_TOOLS contains an unknown tool')
    if (!tools.includes(tool.data)) tools.push(tool.data)
  }
  return { workspaceName, token, port, tools }
}

interface McpServerOptions {
  store: Store
  workspaceId: string
  token?: string
  tools?: readonly McpTool[]
  port: number
}

function bearerToken(request: IncomingMessage): string | undefined {
  const authorization = request.headersDistinct.authorization
  const [header] = authorization ?? []
  if (!header || authorization?.length !== 1) return
  return /^Bearer ([^ ]+)$/i.exec(header)?.[1]
}

function unauthorized(response: ServerResponse): void {
  response.writeHead(401, { 'WWW-Authenticate': 'Bearer' }).end()
}

async function readBody(request: IncomingMessage): Promise<Buffer<ArrayBuffer> | undefined> {
  if (Number(request.headers['content-length']) > MAX_BODY_BYTES) return

  const chunks: Buffer[] = []
  let bytes = 0
  // Leave the socket open on overflow so the client can receive the 413.
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    bytes += chunk.length
    if (bytes > MAX_BODY_BYTES) return
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, bytes)
}

async function forward(
  request: IncomingMessage,
  response: ServerResponse,
  handler: McpHttpHandler,
  authorize: () => McpPrincipal | undefined
): Promise<void> {
  const abort = new AbortController()
  response.once('close', () => abort.abort())

  const body = await readBody(request)
  if (body === undefined) {
    response.writeHead(413, { Connection: 'close' }).end()
    return
  }
  if (abort.signal.aborted) return
  const principal = authorize()
  if (!principal) {
    unauthorized(response)
    return
  }

  const method = request.method
  if (method !== 'GET' && method !== 'POST' && method !== 'DELETE') {
    response.writeHead(405, { Allow: 'GET, POST, DELETE' }).end()
    return
  }
  if (method === 'GET' && body.length > 0) {
    response.writeHead(400).end()
    return
  }

  const headers = new Headers()
  for (const [name, values] of Object.entries(request.headersDistinct)) {
    if (name === 'authorization') continue
    for (const value of values ?? []) headers.append(name, value)
  }
  const result = await handler.fetch(new Request(`http://${LOOPBACK}${ENDPOINT}`, {
    method,
    headers,
    body: body.length > 0 ? body : undefined,
    signal: abort.signal
  }), { authInfo: {
    token: '',
    clientId: principal.id,
    scopes: [...principal.tools],
    expiresAt: principal.expiresAt === undefined ? undefined : principal.expiresAt / 1000,
    extra: { isActive: () => authorize()?.id === principal.id }
  } })
  if (abort.signal.aborted) {
    await result.body?.cancel()
    return
  }
  response.writeHead(result.status, Object.fromEntries(result.headers))
  if (result.body) await pipeline(Readable.fromWeb(result.body), response)
  else response.end()
}

export async function startMcpServer({ store, workspaceId, token, port, tools }: McpServerOptions) {
  if (token !== undefined && !BEARER_CREDENTIAL.test(token)) throw new McpStartupError('Invalid MCP bearer token')
  getWorkspace(store, workspaceId)
  const access = createMcpAccess(token, tools)
  const storeConnection = store.client
  let closing: Promise<void> | undefined
  const handler = createMcpHandler(({ authInfo }) => createMcpServer(store, workspaceId, authInfo ? {
    id: authInfo.clientId,
    tools: mcpTool.array().parse(authInfo.scopes),
    expiresAt: authInfo.expiresAt === undefined ? undefined : authInfo.expiresAt * 1000,
    isActive: typeof authInfo.extra?.['isActive'] === 'function' ? authInfo.extra['isActive'] as () => boolean : undefined
  } : undefined), {
    legacy: 'stateless',
    maxRequestBodySize: MAX_BODY_BYTES,
    logger: {}
  })
  const server = createServer({ headersTimeout: 10_000, requestTimeout: 15_000 }, (request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    if (request.headersDistinct.host?.length !== 1 || !validateHostHeader(request.headers.host, ALLOWED_HOSTS).ok ||
        request.headers.origin !== undefined) {
      response.writeHead(403).end()
    } else if (request.url !== ENDPOINT) {
      response.writeHead(404).end()
    } else {
      const bearer = bearerToken(request)
      const authorize = () => !closing && bearer && store.client === storeConnection ? access.authenticate(bearer) : undefined
      if (!authorize()) {
        unauthorized(response)
        return
      }
      void forward(request, response, handler, authorize).catch((error: unknown) => {
        if (response.destroyed) return
        logEvent({ level: 'error', source: 'mcp', event: 'mcp_request_failed', ...errorDetails(error) })
        if (response.headersSent) response.destroy()
        else response.writeHead(500).end('Request failed')
      })
    }
  })

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, LOOPBACK, () => {
        server.off('error', reject)
        resolve()
      })
    })
  } catch (error) {
    await handler.close()
    const code = (error as NodeJS.ErrnoException).code
    throw new McpStartupError(code === 'EADDRINUSE' ? 'The MCP port is already in use' : 'Could not open the MCP listener', { cause: error })
  }

  function close(): Promise<void> {
    access.clear()
    closing ??= Promise.all([
      new Promise<void>((resolve) => server.close(() => resolve())),
      handler.close()
    ]).then(() => {})
    server.closeAllConnections()
    return closing
  }

  server.on('error', (error) => {
    console.error('MCP listener failed')
    logEvent({ level: 'error', source: 'mcp', event: 'mcp_listener_failed', ...errorDetails(error) })
    void close().catch((error: unknown) => {
      console.error('Could not close the MCP listener')
      logEvent({ level: 'warning', source: 'mcp', event: 'mcp_close_failed', ...errorDetails(error) })
    })
  })
  function auditClient(operation: 'grant_client' | 'revoke_client', clientId: string): void {
    store.db.insert(agentAuditEvents).values({
      workspaceId, actorType: 'human', actorId: 'local-user', operation, targetId: clientId, outcome: 'succeeded'
    }).run()
  }

  function grant(permitted: readonly McpTool[]) {
    if (closing || store.client !== storeConnection) throw new McpStartupError('MCP listener is unavailable')
    const grant = access.grant(permitted)
    try {
      auditClient('grant_client', grant.client.id)
      return grant
    } catch (error) {
      access.revoke(grant.client.id)
      throw error
    }
  }

  function revoke(clientId: string): void {
    if (closing || store.client !== storeConnection || !access.list().some(({ id }) => id === clientId)) return
    auditClient('revoke_client', clientId)
    access.revoke(clientId)
  }

  return { port: (server.address() as { port: number }).port, close, grant, revoke, clients: access.list }
}
