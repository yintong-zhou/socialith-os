import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'
import { ensureWorkspace } from '../services/drafts'
import { openStore } from '../storage/store'
import { startMcpServer } from './http'

const codex = process.env['SOCIALITH_TEST_CODEX_BIN']
const claude = process.env['SOCIALITH_TEST_CLAUDE_BIN']
const run = promisify(execFile)
const platformKeys = new Set([
  'APPDATA', 'HOME', 'LANG', 'LC_ALL', 'LOCALAPPDATA', 'PATH', 'SYSTEMROOT',
  'TEMP', 'TMP', 'TMPDIR', 'USERPROFILE', 'WINDIR', 'XDG_RUNTIME_DIR'
])
const platformEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => platformKeys.has(key.toUpperCase())))

interface Fixture {
  root: string
  workspace: ReturnType<typeof ensureWorkspace>
  token: string
  url: string
}

async function withSyntheticMcp(check: (fixture: Fixture) => Promise<void>): Promise<void> {
  const temp = await realpath(tmpdir())
  const root = await mkdtemp(join(temp, 'socialith-native-mcp-'))
  const migrations = fileURLToPath(new URL('../../../drizzle', import.meta.url))
  const store = openStore(join(root, 'data'), migrations)
  let mcp: Awaited<ReturnType<typeof startMcpServer>> | undefined
  try {
    const workspace = ensureWorkspace(store, 'Synthetic workspace')
    const token = randomBytes(32).toString('base64url')
    mcp = await startMcpServer({ store, workspaceId: workspace.id, token, tools: ['get_workspace'], port: 0 })
    await check({ root, workspace, token, url: 'http://127.0.0.1:' + mcp.port + '/mcp' })
  } finally {
    await mcp?.close()
    store.close()
    const resolved = await realpath(root)
    if (resolved === root && dirname(resolved) === temp) await rm(resolved, { recursive: true, force: true })
  }
}

it.skipIf(!claude)('connects Claude Code as an external MCP client without inference', async () => {
  await withSyntheticMcp(async ({ root, token, url }) => {
    const claudeHome = join(root, 'claude')
    await mkdir(claudeHome)
    const options = {
      cwd: root,
      env: { ...platformEnv, CLAUDE_CONFIG_DIR: claudeHome, ENABLE_CLAUDEAI_MCP_SERVERS: 'false' },
      timeout: 5000,
      windowsHide: true
    }
    await run(claude!, [
      'mcp', 'add', '--scope', 'local', '--transport', 'http', 'socialith', url,
      '--header', 'Authorization: Bearer ' + token
    ], options)
    const { stdout } = await run(claude!, ['mcp', 'list'], options)

    expect(stdout.split(/\r?\n/).find((line) => line.startsWith('socialith:'))).toMatch(/\bConnected\b/)
  })
}, 15_000)

it.skipIf(!codex)('reads a synthetic workspace via Codex App Server without a model turn', async () => {
  await withSyntheticMcp(async ({ root, workspace, token, url }) => {
    const codexHome = join(root, 'codex')
    await mkdir(codexHome)
    const child = spawn(codex!, [
      'app-server', '--listen', 'stdio://', '--disable', 'apps', '--disable', 'plugins', '--disable', 'hooks',
      '--disable', 'shell_tool',
      '-c', 'mcp_servers.socialith.url=' + JSON.stringify(url),
      '-c', 'mcp_servers.socialith.bearer_token_env_var="SOCIALITH_TEST_MCP_TOKEN"',
      '-c', 'mcp_servers.socialith.required=true'
    ], {
      cwd: root,
      env: { ...platformEnv, CODEX_HOME: codexHome, SOCIALITH_TEST_MCP_TOKEN: token },
      signal: AbortSignal.timeout(10_000),
      windowsHide: true
    })
    const closed = new Promise((resolve) => child.once('close', resolve))
    child.on('error', () => {})
    child.stdin.on('error', () => {})
    child.stderr.resume()
    const output = createInterface({ input: child.stdout })
    const messages = output[Symbol.asyncIterator]()
    let requestId = 0

    async function request<T>(method: string, params: object): Promise<T> {
      const id = ++requestId
      child.stdin.write(JSON.stringify({ id, method, params }) + '\n')
      while (true) {
        const { done, value } = await messages.next()
        if (done) throw new Error('Codex closed before replying to ' + method)
        const message = JSON.parse(value) as { id?: number; result?: T; error?: { code: number } }
        if (message.id !== id) continue
        if (!message.result) throw new Error('Codex rejected ' + method + ' (' + message.error?.code + ')')
        return message.result
      }
    }

    try {
      await request('initialize', { clientInfo: { name: 'socialithos', version: '0.1.0' } })
      child.stdin.write('{"method":"initialized"}\n')
      const { thread } = await request<{ thread: { id: string } }>('thread/start', {
        cwd: root, ephemeral: true, approvalPolicy: 'never', approvalsReviewer: 'user', sandbox: 'read-only'
      })
      const result = await request<{ isError?: boolean; structuredContent?: Fixture['workspace'] }>('mcpServer/tool/call', {
        threadId: thread.id, server: 'socialith', tool: 'get_workspace', arguments: {}
      })

      expect(result.isError).not.toBe(true)
      expect(result.structuredContent).toEqual(workspace)
    } finally {
      child.stdin.end()
      await closed
      output.close()
    }
  })
}, 15_000)
