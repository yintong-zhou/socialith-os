import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request, type RequestOptions } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  Client,
  INTERNAL_ERROR,
  INVALID_PARAMS,
  LATEST_PROTOCOL_VERSION,
  StreamableHTTPClientTransport,
  type CallToolResult
} from '@modelcontextprotocol/client'
import { createMcpHandler } from '@modelcontextprotocol/server'
import { describe, expect, it, type TestContext } from 'vitest'
import { draftSchema } from '../services/drafts'
import { importAsset } from '../storage/assets'
import { uuidv7, workspaces } from '../storage/schema'
import { openStore, type Store } from '../storage/store'
import { readMcpConfig, startMcpServer } from './http'
import { createMcpServer } from './server'

const migrations = join(import.meta.dirname, '../../../drizzle')
const workspaceUri = 'socialith://workspace'
const draftUri = (id: string) => `socialith://drafts/${id}`
const token = 'synthetic-socialith-token-for-local-tests'
const authorization = `Bearer ${token}`
const maxBodyBytes = 1024 * 1024
const protocols = [
  { mode: 'auto', era: 'modern', version: '2026-07-28' },
  { mode: 'legacy', era: 'legacy', version: LATEST_PROTOCOL_VERSION }
] as const
type Mode = (typeof protocols)[number]['mode']

function fixture({ onTestFinished }: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'socialith-mcp-'))
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }))
  const store = openStore(join(directory, 'data'), migrations)
  onTestFinished(() => {
    if (store.client.isOpen) store.close()
  })

  const workspace = store.db.insert(workspaces).values({ name: 'Test Studio' }).returning().get()
  const otherWorkspace = store.db.insert(workspaces).values({ name: 'Other Test Studio' }).returning().get()

  function seedAsset(workspaceId: string, name: string) {
    const sourcePath = join(directory, uuidv7())
    writeFileSync(sourcePath, `Synthetic image bytes for ${name}`)
    return importAsset(store, workspaceId, sourcePath, {
      originalName: name,
      mime: 'image/jpeg',
      origin: 'imported'
    })
  }

  return { store, workspace, otherWorkspace, seedAsset }
}

async function connect({ onTestFinished }: TestContext, mode: Mode, transport: StreamableHTTPClientTransport) {
  const client = new Client({ name: 'socialith-test-client', version: '1.0.0' }, { versionNegotiation: { mode } })
  onTestFinished(() => client.close())
  await client.connect(transport, { timeout: 3000 })
  return client
}

function connectInProcess(context: TestContext, store: Store, workspaceId: string, mode: Mode = 'auto') {
  const handler = createMcpHandler(() => createMcpServer(store, workspaceId), { legacy: 'stateless', logger: {} })
  context.onTestFinished(handler.close)
  const transport = new StreamableHTTPClientTransport(new URL('http://127.0.0.1/mcp'), {
    fetch: (url, init) => handler.fetch(new Request(url, init))
  })
  return connect(context, mode, transport)
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args })
  expect(result.isError).not.toBe(true)
  expect(result.content).toEqual([{ type: 'text', text: JSON.stringify(result.structuredContent) }])
  return result.structuredContent
}

async function readJsonResource(client: Client, uri: string) {
  const { contents } = await client.readResource({ uri }, { cacheMode: 'bypass' })
  expect(contents).toHaveLength(1)
  const content = contents[0]
  expect(content).toMatchObject({ uri, mimeType: 'application/json' })
  if (!content || !('text' in content) || typeof content.text !== 'string') {
    throw new Error('Expected JSON resource text')
  }
  return JSON.parse(content.text) as unknown
}

function expectToolError(result: CallToolResult, message: string | RegExp) {
  expect(result).toMatchObject({
    isError: true,
    content: [{ type: 'text', text: typeof message === 'string' ? message : expect.stringMatching(message) }]
  })
}

describe('MCP protocol', () => {
  it.for(protocols)('discovers typed tools and resources in the $era era', async ({ mode, era, version }, context) => {
    const { store, workspace } = fixture(context)
    const client = await connectInProcess(context, store, workspace.id, mode)
    expect(client.getProtocolEra()).toBe(era)
    expect(client.getNegotiatedProtocolVersion()).toBe(version)

    const { tools } = await client.listTools()
    expect(tools.map(({ name }) => name).sort()).toEqual([
      'archive_draft', 'create_draft', 'get_draft', 'get_workspace', 'list_assets', 'list_drafts', 'update_draft'
    ])
    for (const { name, inputSchema, outputSchema, annotations } of tools) {
      expect(inputSchema).toMatchObject({ type: 'object', additionalProperties: false })
      expect(inputSchema.properties).not.toHaveProperty('workspaceId')
      expect(outputSchema).toMatchObject({ type: 'object' })
      const readOnly = name.startsWith('get_') || name.startsWith('list_')
      expect(annotations).toEqual({
        readOnlyHint: readOnly,
        destructiveHint: name === 'archive_draft',
        idempotentHint: readOnly || name === 'archive_draft',
        openWorldHint: false
      })
    }

    const { resources } = await client.listResources()
    expect(resources.map(({ uri }) => uri)).toEqual([workspaceUri])
    const { resourceTemplates } = await client.listResourceTemplates()
    expect(resourceTemplates.map(({ uriTemplate }) => uriTemplate)).toEqual(['socialith://drafts/{draftId}'])

    const expectedWorkspace = { ...workspace, createdAt: new Date(workspace.createdAt).toISOString() }
    expect(await call(client, 'get_workspace')).toEqual(expectedWorkspace)
    expect(await readJsonResource(client, workspaceUri)).toEqual(expectedWorkspace)
  })

  it('creates, reads and revises drafts while preserving omitted fields and attachment order', async (context) => {
    const { store, workspace, seedAsset } = fixture(context)
    const first = await seedAsset(workspace.id, 'first.jpg')
    const second = await seedAsset(workspace.id, 'second.jpg')
    const client = await connectInProcess(context, store, workspace.id)
    const assetIds = [second.id, first.id]

    const draft = draftSchema.parse(await call(client, 'create_draft', { caption: 'First caption', assetIds }))
    const draftId = draft.id
    expect(draft).toMatchObject({
      workspaceId: workspace.id,
      archivedAt: null,
      version: { number: 1, caption: 'First caption', assetIds }
    })
    expect(await call(client, 'get_draft', { draftId })).toEqual(draft)

    const revised = draftSchema.parse(await call(client, 'update_draft', { draftId, caption: 'Second caption' }))
    expect(revised).toMatchObject({
      id: draftId,
      version: { number: 2, caption: 'Second caption', assetIds }
    })
    expect(revised.version.id).not.toBe(draft.version.id)

    const reorderedIds = [first.id, second.id]
    const reordered = await call(client, 'update_draft', { draftId, assetIds: reorderedIds })
    expect(reordered).toMatchObject({
      id: draftId,
      version: { number: 3, caption: 'Second caption', assetIds: reorderedIds }
    })
    expect(await call(client, 'list_drafts')).toEqual({ drafts: [reordered] })
    expect(await readJsonResource(client, draftUri(draftId))).toEqual(reordered)
    const { resources } = await client.listResources()
    expect(resources.map(({ uri }) => uri).sort()).toEqual([draftUri(draftId), workspaceUri])
  })

  it('archives a draft idempotently and refuses subsequent revisions', async (context) => {
    const { store, workspace } = fixture(context)
    const client = await connectInProcess(context, store, workspace.id)
    const draft = draftSchema.parse(await call(client, 'create_draft', { caption: 'Keep this version' }))
    const draftId = draft.id

    expect((await client.listResources()).resources.map(({ uri }) => uri)).toContain(draftUri(draftId))
    const archived = draftSchema.parse(await call(client, 'archive_draft', { draftId }))
    expect(archived.archivedAt).toEqual(expect.any(String))
    expect(archived.version).toEqual(draft.version)
    expect(await call(client, 'archive_draft', { draftId })).toEqual(archived)
    expectToolError(await client.callTool({ name: 'update_draft', arguments: { draftId, caption: 'Revision' } }), /archived/i)

    expect(await call(client, 'get_draft', { draftId })).toEqual(archived)
    expect(await call(client, 'list_drafts')).toEqual({ drafts: [] })
    expect(await readJsonResource(client, draftUri(draftId))).toEqual(archived)
    const { resources } = await client.listResources(undefined, { cacheMode: 'bypass' })
    expect(resources.map(({ uri }) => uri)).toEqual([workspaceUri])
  })

  it('scopes draft, resource and asset operations to the connected workspace', async (context) => {
    const { store, workspace, otherWorkspace, seedAsset } = fixture(context)
    const localAsset = await seedAsset(workspace.id, 'C:\\private\\local.jpg')
    const foreignAsset = await seedAsset(otherWorkspace.id, 'other.jpg')
    const client = await connectInProcess(context, store, workspace.id)
    const otherClient = await connectInProcess(context, store, otherWorkspace.id)
    const foreignDraft = draftSchema.parse(await call(otherClient, 'create_draft', { caption: 'Other workspace caption' }))
    const draftId = foreignDraft.id

    expect(await call(client, 'list_assets')).toEqual({
      assets: [{ ...localAsset, originalName: 'local.jpg', createdAt: new Date(localAsset.createdAt).toISOString() }]
    })
    expect(await call(client, 'list_drafts')).toEqual({ drafts: [] })
    expect((await client.listResources()).resources.map(({ uri }) => uri)).toEqual([workspaceUri])

    for (const tool of ['get_draft', 'archive_draft', 'update_draft']) {
      const args = tool === 'update_draft' ? { draftId, caption: 'Blocked' } : { draftId }
      expectToolError(await client.callTool({ name: tool, arguments: args }), /draft not found/i)
    }
    const uri = draftUri(draftId)
    await expect(client.readResource({ uri })).rejects.toMatchObject({ code: INVALID_PARAMS, data: { uri } })

    const foreignAttachment = { caption: 'Blocked', assetIds: [localAsset.id, foreignAsset.id] }
    expectToolError(await client.callTool({ name: 'create_draft', arguments: foreignAttachment }), /asset.*workspace/i)
    expect(await call(client, 'list_drafts')).toEqual({ drafts: [] })

    const localDraft = draftSchema.parse(await call(client, 'create_draft', { caption: 'Local' }))
    expectToolError(await client.callTool({
      name: 'update_draft',
      arguments: { draftId: localDraft.id, ...foreignAttachment }
    }), /asset.*workspace/i)
    expect(await call(client, 'get_draft', { draftId: localDraft.id })).toEqual(localDraft)
    expect(await call(otherClient, 'get_draft', { draftId })).toEqual(foreignDraft)
  })

  it('rejects invalid tool inputs without applying a write', async (context) => {
    const { store, workspace, otherWorkspace, seedAsset } = fixture(context)
    const asset = await seedAsset(workspace.id, 'first.jpg')
    const client = await connectInProcess(context, store, workspace.id)
    const caption = 'x'.repeat(2200)
    const draft = draftSchema.parse(await call(client, 'create_draft', { caption }))
    const invalidCalls = [
      { name: 'create_draft', arguments: { caption: caption + 'x' } },
      { name: 'create_draft', arguments: { caption, assetIds: Array.from({ length: 21 }, () => uuidv7()) } },
      { name: 'create_draft', arguments: { caption, assetIds: [asset.id, asset.id] } },
      { name: 'create_draft', arguments: { caption, workspaceId: otherWorkspace.id } },
      { name: 'get_workspace', arguments: { workspaceId: otherWorkspace.id } },
      { name: 'get_draft', arguments: { draftId: 'invalid' } },
      { name: 'update_draft', arguments: { draftId: draft.id, caption: caption + 'x' } }
    ]
    for (const input of invalidCalls) {
      expectToolError(await client.callTool(input), /input validation error/i)
    }
    expectToolError(await client.callTool({
      name: 'create_draft',
      arguments: { caption, assetIds: Array.from({ length: 33 }, () => uuidv7()) }
    }), /maximum of 32 elements/i)
    expect(await call(client, 'list_drafts')).toEqual({ drafts: [draft] })
  })

  it('sanitizes unexpected storage failures in tool and resource responses', async (context) => {
    const { store, workspace } = fixture(context)
    const client = await connectInProcess(context, store, workspace.id)
    store.close()

    expectToolError(await client.callTool({ name: 'get_workspace' }), 'Request failed')
    await expect(client.readResource({ uri: workspaceUri })).rejects.toMatchObject({
      code: INTERNAL_ERROR,
      message: 'Request failed',
      data: undefined
    })
  })
})

async function listen(context: TestContext) {
  const { store, workspace } = fixture(context)
  const listener = await startMcpServer({ store, workspaceId: workspace.id, token, port: 0 })
  context.onTestFinished(listener.close)
  return { ...listener, workspace }
}

function postStatus(port: number, path: string, headers: RequestOptions['headers'], body: Buffer[] = []) {
  return new Promise<number | undefined>((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path, method: 'POST', headers, agent: false }, (res) => {
      res.once('end', () => resolve(res.statusCode))
      res.once('error', reject)
      res.resume()
    })
    req.setTimeout(3000, () => req.destroy(new Error('Local HTTP request timed out')))
    req.once('error', reject)
    for (const chunk of body) req.write(chunk)
    req.end()
  })
}

describe('MCP loopback listener', () => {
  it.for(protocols)('serves the real SDK over a socket in the $era era', async ({ mode, era }, context) => {
    const { port, workspace } = await listen(context)
    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
      requestInit: { headers: { authorization } }
    })
    const client = await connect(context, mode, transport)
    expect(client.getProtocolEra()).toBe(era)
    expect(await call(client, 'get_workspace')).toMatchObject({ id: workspace.id, name: workspace.name })
  })

  it('rejects untrusted Host or Origin, unexpected paths and invalid authorization', async (context) => {
    const { port } = await listen(context)
    expect(await postStatus(port, '/mcp', { authorization, host: 'external.invalid' })).toBe(403)
    expect(await postStatus(port, '/mcp', { authorization, origin: 'http://127.0.0.1' })).toBe(403)
    expect(await postStatus(port, '/other', { authorization })).toBe(404)
    expect(await postStatus(port, '/mcp?unexpected=true', { authorization })).toBe(404)
    expect(await postStatus(port, '/mcp', {})).toBe(401)
    expect(await postStatus(port, '/mcp', { authorization: `Bearer ${'x'.repeat(token.length)}` })).toBe(401)
    const duplicateAuthorization = ['Host', `127.0.0.1:${port}`, 'Authorization', authorization, 'Authorization', authorization]
    expect(await postStatus(port, '/mcp', duplicateAuthorization)).toBe(401)
  })

  it('limits the declared and streamed body size to one MiB', async (context) => {
    const { port } = await listen(context)
    const headers = { authorization, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }
    expect(await postStatus(port, '/mcp', { ...headers, 'content-length': maxBodyBytes + 1 })).toBe(413)

    const initialize = Buffer.from(JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: LATEST_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'test', version: '1.0.0' }
      }
    }))
    const chunked = { ...headers, 'transfer-encoding': 'chunked' }
    const padding = Buffer.alloc(maxBodyBytes - initialize.length, ' ')
    expect(await postStatus(port, '/mcp', chunked, [initialize, padding])).toBe(200)
    expect(await postStatus(port, '/mcp', chunked, [initialize, padding, Buffer.from(' ')])).toBe(413)
  })
})

describe('readMcpConfig', () => {
  const env = { SOCIALITH_MCP_WORKSPACE: 'Test Studio', SOCIALITH_MCP_TOKEN: token }

  it('defaults to disabled and reads the workspace, bearer token and port when enabled', () => {
    expect(readMcpConfig({})).toBeUndefined()
    expect(readMcpConfig({ SOCIALITH_MCP_TOKEN: token })).toBeUndefined()
    expect(readMcpConfig(env)).toEqual({ workspaceName: 'Test Studio', token, port: 47821 })
    expect(readMcpConfig({ ...env, SOCIALITH_MCP_PORT: '49112' })).toEqual({ workspaceName: 'Test Studio', token, port: 49112 })
  })

  it('rejects missing, short or malformed tokens when enabled', () => {
    expect(() => readMcpConfig({ SOCIALITH_MCP_WORKSPACE: env.SOCIALITH_MCP_WORKSPACE })).toThrow('SOCIALITH_MCP_TOKEN')
    expect(() => readMcpConfig({ ...env, SOCIALITH_MCP_TOKEN: 'x'.repeat(31) })).toThrow('SOCIALITH_MCP_TOKEN')
    expect(() => readMcpConfig({ ...env, SOCIALITH_MCP_TOKEN: `${token} invalid` })).toThrow('SOCIALITH_MCP_TOKEN')
  })

  it.each(['', '0', '-1', '65536', '1.5', 'not-a-port'])('rejects invalid port %j', (port) => {
    expect(() => readMcpConfig({ ...env, SOCIALITH_MCP_PORT: port })).toThrow('SOCIALITH_MCP_PORT')
  })
})
