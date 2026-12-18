import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  createMcpHandler,
  localhostAllowedHostnames,
  validateHostHeader,
  type McpHttpHandler
} from '@modelcontextprotocol/server'
import type { Store } from '../storage/store'
import { createMcpServer } from './server'

const LOOPBACK = '127.0.0.1'
const ENDPOINT = '/mcp'
const DEFAULT_PORT = 47821
const MAX_BODY_BYTES = 1024 * 1024
const ALLOWED_HOSTS = localhostAllowedHostnames()
const BEARER_CREDENTIAL = /^[A-Za-z0-9._~+/-]{32,}=*$/

export class McpStartupError extends Error {}

export function readMcpConfig(env: NodeJS.ProcessEnv) {
  const workspaceName = env['SOCIALITH_MCP_WORKSPACE']
  if (!workspaceName) return undefined

  const token = env['SOCIALITH_MCP_TOKEN']
  if (!token || !BEARER_CREDENTIAL.test(token)) {
    throw new McpStartupError('SOCIALITH_MCP_TOKEN must contain at least 32 valid bearer characters')
  }

  const portSetting = env['SOCIALITH_MCP_PORT']
  const port = portSetting === undefined ? DEFAULT_PORT : Number(portSetting)
  if ((portSetting !== undefined && !/^\d+$/.test(portSetting)) || port < 1 || port > 65535) {
    throw new McpStartupError('SOCIALITH_MCP_PORT must be an integer from 1 to 65535')
  }
  return { workspaceName, token, port }
}

interface McpServerOptions {
  store: Store
  workspaceId: string
  token: string
  port: number
}

const digest = (value: string): Buffer => createHash('sha256').update(value).digest()

function isAuthorized(request: IncomingMessage, tokenDigest: Buffer): boolean {
  const authorization = request.headersDistinct.authorization
  const [header] = authorization ?? []
  if (!header || authorization?.length !== 1) return false
  const token = /^Bearer ([^ ]+)$/i.exec(header)?.[1]
  return token !== undefined && timingSafeEqual(digest(token), tokenDigest)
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
  handler: McpHttpHandler
): Promise<void> {
  const abort = new AbortController()
  response.once('close', () => abort.abort())

  const body = await readBody(request)
  if (body === undefined) {
    response.writeHead(413, { Connection: 'close' }).end()
    return
  }
  if (abort.signal.aborted) return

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
  }))
  if (abort.signal.aborted) {
    await result.body?.cancel()
    return
  }
  response.writeHead(result.status, Object.fromEntries(result.headers))
  if (result.body) await pipeline(Readable.fromWeb(result.body), response)
  else response.end()
}

export async function startMcpServer({ store, workspaceId, token, port }: McpServerOptions) {
  if (!BEARER_CREDENTIAL.test(token)) throw new McpStartupError('Invalid MCP bearer token')
  const tokenDigest = digest(token)
  const handler = createMcpHandler(() => createMcpServer(store, workspaceId), {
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
    } else if (!isAuthorized(request, tokenDigest)) {
      response.writeHead(401, { 'WWW-Authenticate': 'Bearer' }).end()
    } else {
      void forward(request, response, handler).catch(() => {
        if (response.destroyed) return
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
    throw new McpStartupError(code === 'EADDRINUSE' ? 'The MCP port is already in use' : 'Could not open the MCP listener')
  }

  let closing: Promise<void> | undefined
  function close(): Promise<void> {
    closing ??= Promise.all([
      new Promise<void>((resolve) => server.close(() => resolve())),
      handler.close()
    ]).then(() => {})
    server.closeAllConnections()
    return closing
  }

  server.on('error', () => {
    console.error('MCP listener failed')
    void close().catch(() => console.error('Could not close the MCP listener'))
  })
  return { port: (server.address() as { port: number }).port, close }
}
