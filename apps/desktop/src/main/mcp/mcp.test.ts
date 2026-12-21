import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
import { describe, expect, it, vi, type TestContext } from 'vitest'
import { MCP_TOOLS, type McpTool } from '../../shared/mcp'
import { draftSchema } from '../services/drafts'
import { setNicheDecision } from '../services/niche-validation'
import { bundledSkillsRoot, skillRegistrySchema } from '../skills/registry'
import { importAsset } from '../storage/assets'
import { agentAuditEvents, contents, uuidv7, workspaces } from '../storage/schema'
import { openStore, reconnect, type Store } from '../storage/store'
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

  return { directory, store, workspace, otherWorkspace, seedAsset }
}

async function connect({ onTestFinished }: TestContext, mode: Mode, transport: StreamableHTTPClientTransport) {
  const client = new Client({ name: 'socialith-test-client', version: '1.0.0' }, { versionNegotiation: { mode } })
  onTestFinished(() => client.close())
  await client.connect(transport, { timeout: 3000 })
  return client
}

function connectInProcess(context: TestContext, store: Store, workspaceId: string, mode: Mode = 'auto', skillsRoot?: string) {
  const handler = createMcpHandler(() => createMcpServer(store, workspaceId, { id: 'test-client', tools: MCP_TOOLS }, skillsRoot), {
    legacy: 'stateless', logger: {}
  })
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
      'archive_draft', 'check_writing', 'create_draft', 'get_draft', 'get_niche_brief', 'get_skill_instructions', 'get_workspace', 'humanize_text', 'lint_caption',
      'list_assets', 'list_drafts', 'score_hooks', 'time_script', 'update_draft', 'update_niche_brief'
    ])
    for (const { name, inputSchema, outputSchema, annotations } of tools) {
      expect(inputSchema).toMatchObject({ type: 'object', additionalProperties: false })
      expect(inputSchema.properties).not.toHaveProperty('workspaceId')
      expect(outputSchema).toMatchObject({ type: 'object' })
      const readOnly = name.startsWith('get_') || name.startsWith('list_') || ['lint_caption', 'score_hooks', 'time_script', 'humanize_text', 'check_writing'].includes(name)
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
    expect(await call(client, 'lint_caption', { caption: '#fyp Synthetic caption', keywords: ['trail'] }))
      .toMatchObject({ verdict: 'fix', hashtags: ['#fyp'] })
    expect(await call(client, 'score_hooks', { hooks: ['I lost $18,000 on one missing contract.', 'Hey guys'] }))
      .toMatchObject({ results: [{ score: 81.4, verdict: 'strong' }, { verdict: 'weak', flags: ['greeting'] }] })
    expect(await call(client, 'time_script', { script: 'Synthetic hook line\nSynthetic closing line', target: 30 }))
      .toMatchObject({ wpm: 165, target: 30, totalWords: 6, beats: [{ label: 'hook' }, { label: 'hookCta' }], notes: [{ id: 'hookAbstract' }, { id: 'loop', words: ['line', 'synthetic'] }, { id: 'underTarget' }] })
    expect(await call(client, 'humanize_text', { text: 'Synthetic caption — leverage it. Follow for more.' }))
      .toEqual({
        text: 'Synthetic caption, use it. Follow for more.',
        invisible: [],
        typographic: [{ char: '—', replacement: ',', count: 1 }],
        lexical: [{ find: 'leverage', replace: 'use', family: 'verbs', count: 1 }],
        structures: [{ id: 'followBait', count: 1 }]
      })
    expect(await call(client, 'check_writing', { text: 'Synthetic caption.' }))
      .toMatchObject({ overall: 62, verdict: 'review', weakest: 'sentenceVariety' })
    expect(await call(client, 'get_skill_instructions', { sourceId: 'instagram-agent-skill', skillName: 'ig-caption' }))
      .toMatchObject({ sourceId: 'instagram-agent-skill', skillName: 'ig-caption', verdict: 'restricted', instructions: expect.stringContaining('name: ig-caption') })
  })

  it('refuses missing, changed, unknown or rejected skill instructions and audits reads without their content', async (context) => {
    const { directory, store, workspace } = fixture(context)
    const upstream = await bundledSkillsRoot()
    const registry = skillRegistrySchema.parse(JSON.parse(readFileSync(join(upstream, 'registry.json'), 'utf8')))
    const source = registry.sources.find(({ id }) => id === 'instagram-agent-skill')!
    const skill = source.skills.find(({ name }) => name === 'ig-viral')!
    const relativeDirectory = join(source.id, skill.path)
    const instructions = readFileSync(join(upstream, relativeDirectory, 'SKILL.md'))
    mkdirSync(join(directory, relativeDirectory), { recursive: true })
    const registryPath = join(directory, 'registry.json')
    const markdownPath = join(directory, relativeDirectory, 'SKILL.md')
    writeFileSync(registryPath, JSON.stringify(registry))

    const client = await connectInProcess(context, store, workspace.id, 'auto', directory)
    const name = 'get_skill_instructions'
    const args = { sourceId: source.id, skillName: skill.name }
    expectToolError(await client.callTool({ name, arguments: args }), 'Request failed')
    writeFileSync(markdownPath, instructions)
    expect(await call(client, name, args)).toEqual({
      ...args, commit: source.commit, verdict: skill.verdict, restrictions: skill.restrictions,
      instructions: instructions.toString('utf8')
    })
    writeFileSync(markdownPath, 'Unexpected Markdown')
    expectToolError(await client.callTool({ name, arguments: args }), 'Request failed')
    expectToolError(await client.callTool({ name, arguments: { ...args, skillName: 'unknown' } }), 'Request failed')
    writeFileSync(markdownPath, instructions)
    skill.verdict = 'rejected'
    writeFileSync(registryPath, JSON.stringify(registry))
    expectToolError(await client.callTool({ name, arguments: args }), 'Request failed')

    expect(store.db.select().from(agentAuditEvents).all()).toMatchObject(
      ['failed', 'succeeded', 'failed', 'failed', 'failed'].map((outcome) => ({ operation: name, outcome, targetId: null }))
    )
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

    const { id, workspaceId, sha256, size, mime, origin, createdAt } = localAsset
    expect(await call(client, 'list_assets')).toEqual({ assets: [{
      id, workspaceId, sha256, size, mime, origin, originalName: 'local.jpg', createdAt: new Date(createdAt).toISOString()
    }] })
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

  it('writes only niche brief content, bound to the workspace, and resets an operator decision', async (context) => {
    const { store, workspace, otherWorkspace } = fixture(context)
    const client = await connectInProcess(context, store, workspace.id)
    const otherClient = await connectInProcess(context, store, otherWorkspace.id)
    // The largest valid brief has exactly 32 input elements, the server's limit.
    const brief = {
      niche: 'Field work', audience: 'Technicians', positioning: 'Practical tips', voice: 'Plain',
      pillars: ['A', 'B', 'C', 'D', 'E', 'F'],
      formats: [1, 2, 3, 4, 5].map((n) => ({ name: `Format ${n}`, description: 'Carousel', cadence: 'weekly' }))
    }
    expect(await call(client, 'get_niche_brief')).toEqual({ brief: null })
    const saved = await call(client, 'update_niche_brief', brief)
    expect(saved).toMatchObject({ brief: { ...brief, comparisonId: null, assessment: null, decision: 'undecided', decidedAt: null } })
    expect(await call(client, 'get_niche_brief')).toEqual(saved)
    expect(await call(otherClient, 'get_niche_brief')).toEqual({ brief: null })

    setNicheDecision(store, workspace.id, 'go', 'Operator call')
    expect(await call(client, 'update_niche_brief', brief)).toMatchObject({ brief: { decision: 'go', decisionNote: 'Operator call' } })
    expect(await call(client, 'update_niche_brief', { ...brief, voice: 'Warmer' })).toMatchObject({ brief: { decision: 'undecided', decidedAt: null } })

    for (const extra of [{ decision: 'go' }, { decisionNote: 'x' }, { assessment: null }, { comparisonId: null }, { workspaceId: otherWorkspace.id }]) {
      expectToolError(await client.callTool({ name: 'update_niche_brief', arguments: { ...brief, pillars: ['A', 'B', 'C'], ...extra } }), /input validation error/i)
    }
    expect(await call(client, 'get_niche_brief')).toMatchObject({ brief: { voice: 'Warmer', decision: 'undecided' } })
    expect(store.db.select().from(agentAuditEvents).all().filter(({ operation }) => operation === 'update_niche_brief').map(({ outcome }) => outcome))
      .toEqual([...Array(3).fill('succeeded'), ...Array(5).fill('failed')])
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

async function listen(context: TestContext, tools: readonly McpTool[] = MCP_TOOLS) {
  const { store, workspace } = fixture(context)
  const listener = await startMcpServer({ store, workspaceId: workspace.id, token, tools, port: 0 })
  context.onTestFinished(listener.close)
  return { ...listener, workspace, store }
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
    expect(readMcpConfig(env)).toEqual({ workspaceName: 'Test Studio', token, port: 47821, tools: [] })
    expect(readMcpConfig({ ...env, SOCIALITH_MCP_PORT: '49112', SOCIALITH_MCP_TOOLS: 'get_workspace, list_drafts' }))
      .toEqual({ workspaceName: 'Test Studio', token, port: 49112, tools: ['get_workspace', 'list_drafts'] })
    expect(() => readMcpConfig({ ...env, SOCIALITH_MCP_TOOLS: 'publish' })).toThrow('SOCIALITH_MCP_TOOLS')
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

function connectBearer(context: TestContext, port: number, bearer: string, mode: Mode = 'auto') {
  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${bearer}` } }
  })
  return connect(context, mode, transport)
}

describe('MCP grants and audit', () => {
  it('requires an explicit skill grant and invalidates access when revoked', async (context) => {
    const listener = await listen(context, [])
    const name = 'get_skill_instructions'
    const args = { sourceId: 'instagram-agent-skill', skillName: 'ig-profile' }
    const existing = listener.grant(['get_workspace'])
    const existingClient = await connectBearer(context, listener.port, existing.token)
    expect((await existingClient.listTools()).tools.map((tool) => tool.name)).toEqual(['get_workspace'])
    expectToolError(await existingClient.callTool({ name, arguments: args }), 'Action not permitted')

    const grant = listener.grant([name])
    const client = await connectBearer(context, listener.port, grant.token)
    expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual([name])
    expect(await call(client, name, args)).toMatchObject({ verdict: 'allowed', restrictions: [] })
    listener.revoke(grant.client.id)
    expect(await postStatus(listener.port, '/mcp', { authorization: 'Bearer ' + grant.token })).toBe(401)
  })

  it.for(protocols)('defaults to no access and hides ungranted tools and resources in the $era era', async ({ mode }, context) => {
    const listener = await listen(context, [])
    const client = await connectBearer(context, listener.port, token, mode)

    expect((await client.listTools()).tools).toEqual([])
    expect((await client.listResources()).resources).toEqual([])
    expect((await client.listResourceTemplates()).resourceTemplates).toEqual([])
    expectToolError(await client.callTool({ name: 'create_draft', arguments: { caption: 'Unapproved draft' } }), 'Action not permitted')
    await expect(client.readResource({ uri: workspaceUri })).rejects.toThrow('Action not permitted')
    expect(listener.store.db.select().from(contents).all()).toEqual([])
    expect(listener.store.db.select().from(agentAuditEvents).all()).toMatchObject([
      { actorId: 'environment', workspaceId: listener.workspace.id, operation: 'create_draft', outcome: 'denied' },
      { actorId: 'environment', workspaceId: listener.workspace.id, operation: 'get_workspace', outcome: 'denied' }
    ])
  })

  it('audits a scoped draft write and denies external operations without retaining inputs or tokens', async (context) => {
    const listener = await listen(context, [])
    const { client: grant, token: bearer } = listener.grant(['create_draft', 'get_workspace'])
    const client = await connectBearer(context, listener.port, bearer)
    const caption = 'Synthetic private payload'
    const unknown = 'publish-secret-looking-input'

    expect((await client.listTools()).tools.map(({ name }) => name).sort()).toEqual(['create_draft', 'get_workspace'])
    const draft = draftSchema.parse(await call(client, 'create_draft', { caption }))
    expectToolError(await client.callTool({ name: unknown, arguments: { caption } }), 'Action not permitted')
    expectToolError(await client.callTool({ name: 'archive_draft', arguments: { draftId: draft.id } }), 'Action not permitted')

    const audit = listener.store.db.select().from(agentAuditEvents).all()
    expect(audit).toMatchObject([
      { actorType: 'human', operation: 'grant_client', outcome: 'succeeded', targetId: grant.id },
      { actorId: grant.id, operation: 'create_draft', outcome: 'succeeded', targetId: draft.id, workspaceId: listener.workspace.id },
      { actorId: grant.id, operation: 'unknown_tool', outcome: 'denied', targetId: null },
      { actorId: grant.id, operation: 'archive_draft', outcome: 'denied', targetId: null }
    ])
    for (const secret of [bearer, caption, unknown, token]) expect(JSON.stringify(audit)).not.toContain(secret)
    expect(() => listener.store.client.exec('UPDATE agent_audit_events SET outcome = \'failed\'')).toThrow('append-only')
    expect(() => listener.store.client.exec('DELETE FROM agent_audit_events')).toThrow('append-only')
  })

  it('does not commit a draft when the success audit insert fails', async (context) => {
    const listener = await listen(context, ['create_draft'])
    const client = await connectBearer(context, listener.port, token)
    listener.store.client.exec(`
      CREATE TRIGGER reject_successful_audit BEFORE INSERT ON agent_audit_events
      WHEN NEW.operation = 'create_draft' AND NEW.outcome = 'succeeded'
      BEGIN SELECT RAISE(ABORT, 'Synthetic audit failure'); END
    `)
    expectToolError(await client.callTool({ name: 'create_draft', arguments: { caption: 'Rollback' } }), 'Request failed')
    expect(listener.store.db.select().from(contents).all()).toEqual([])
    expect(listener.store.db.select().from(agentAuditEvents).all()).toMatchObject([
      { actorId: 'environment', operation: 'create_draft', outcome: 'failed' }
    ])
  })

  it('revokes and expires credentials, and excludes tokens from a replaced store connection', async (context) => {
    const listener = await listen(context, [])
    const revoked = listener.grant(['get_workspace'])
    const client = await connectBearer(context, listener.port, revoked.token)
    expect(await call(client, 'get_workspace')).toMatchObject({ id: listener.workspace.id })

    listener.revoke(revoked.client.id)
    expect(await postStatus(listener.port, '/mcp', { authorization: 'Bearer ' + revoked.token })).toBe(401)

    const expired = listener.grant(['get_workspace'])
    const time = vi.spyOn(Date, 'now').mockReturnValue(expired.client.expiresAt)
    try {
      expect(await postStatus(listener.port, '/mcp', { authorization: 'Bearer ' + expired.token })).toBe(401)
    } finally {
      time.mockRestore()
    }

    const beforeRestore = listener.grant(['get_workspace'])
    listener.store.close()
    reconnect(listener.store)
    expect(await postStatus(listener.port, '/mcp', { authorization: 'Bearer ' + beforeRestore.token })).toBe(401)
  })
})
