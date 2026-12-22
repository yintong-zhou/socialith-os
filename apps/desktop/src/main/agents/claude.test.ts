import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClaudeSessionRequest } from '../../shared/agent'
import { claudeArgs, claudeEnv, createClaudeTerminal, parseClaudeAccount, parseClaudeAuth, readClaudeAuth, type ClaudeAuth, type Pty } from './claude'
import { MCP_TOKEN_VARIABLE } from './codex-protocol'

describe('claudeArgs', () => {
  it('runs the interactive CLI restricted, with manual approval, an ANSI theme and no MCP server by default', () => {
    expect(claudeArgs(undefined, false, true)).toEqual([
      '--restricted', '--strict-mcp-config', '--permission-mode', 'manual', '--settings', '{"theme":"dark-ansi"}'
    ])
    expect(claudeArgs(undefined, false, false)).toContain('{"theme":"light-ansi"}')
  })

  it('never starts in print mode or with a prompt', () => {
    const args = claudeArgs('http://127.0.0.1:1/mcp', true, true)
    expect(args).not.toContain('-p')
    expect(args).not.toContain('--print')
    expect(args.at(-1)).toBe('--continue')
  })

  it('references the bearer variable instead of the token', () => {
    const args = claudeArgs('http://127.0.0.1:4100/mcp', false, true)
    const config = JSON.parse(args[args.indexOf('--mcp-config') + 1]!)
    expect(config).toEqual({ mcpServers: { socialith: {
      type: 'http', url: 'http://127.0.0.1:4100/mcp', headers: { Authorization: 'Bearer ${' + MCP_TOKEN_VARIABLE + '}' }
    } } })
  })
})

describe('claudeEnv', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('drops provider keys and settings that would switch to API billing or another profile', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-ant-test')
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'token')
    vi.stubEnv('CLAUDE_CODE_USE_BEDROCK', '1')
    vi.stubEnv('CLAUDE_CONFIG_DIR', 'C:\\Users\\me\\.claude')
    const env = claudeEnv('C:\\app\\claude-home', 'grant-token')
    expect(env['ANTHROPIC_API_KEY']).toBeUndefined()
    expect(env['ANTHROPIC_AUTH_TOKEN']).toBeUndefined()
    expect(env['CLAUDE_CODE_USE_BEDROCK']).toBeUndefined()
    expect(env['CLAUDE_CONFIG_DIR']).toBe('C:\\app\\claude-home')
    expect(env[MCP_TOKEN_VARIABLE]).toBe('grant-token')
  })

  it('sets no token variable without a grant', () => {
    expect(claudeEnv('C:\\app\\claude-home')).not.toHaveProperty(MCP_TOKEN_VARIABLE)
  })
})

describe('parseClaudeAuth', () => {
  const status = { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', email: 'someone@example.test' }

  it('accepts only a first-party subscription login', () => {
    expect(parseClaudeAuth(JSON.stringify(status))).toBe('ready')
  })

  it.each([
    ['signed out', { ...status, loggedIn: false, authMethod: 'none' }],
    ['an API key', { ...status, authMethod: 'api_key' }],
    ['the Console', { ...status, authMethod: 'console' }],
    ['a cloud provider', { ...status, apiProvider: 'bedrock' }]
  ])('asks to sign in for %s', (_name, value) => {
    expect(parseClaudeAuth(JSON.stringify(value))).toBe('authentication_required')
  })

  it.each(['', 'not json', '{"loggedIn":"yes"}'])('reports %j as unavailable', (stdout) => {
    expect(parseClaudeAuth(stdout)).toBe('unavailable')
  })
})

describe('parseClaudeAccount', () => {
  const status = {
    loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'team',
    email: 'someone@example.test', orgId: 'org-1', orgName: 'Example Org'
  }

  it('returns the plan tier and nothing that identifies the person', () => {
    const account = parseClaudeAccount(JSON.stringify(status))
    expect(account).toEqual({ status: 'ready', plan: 'team' })
    expect(JSON.stringify(account)).not.toMatch(/example|org-1/i)
  })

  it('drops a missing or unexpected plan value', () => {
    expect(parseClaudeAccount(JSON.stringify({ ...status, subscriptionType: undefined })).plan).toBeNull()
    expect(parseClaudeAccount(JSON.stringify({ ...status, subscriptionType: 'Team <b>' })).plan).toBeNull()
  })

  it('reports no plan when signed out or on an API key', () => {
    expect(parseClaudeAccount(JSON.stringify({ ...status, loggedIn: false }))).toEqual({ status: 'authentication_required', plan: null })
    expect(parseClaudeAccount(JSON.stringify({ ...status, authMethod: 'api_key' }))).toEqual({ status: 'authentication_required', plan: null })
  })
})

class FakePty implements Pty {
  written: string[] = []
  size?: [number, number]
  killed = false
  private dataListener?: (data: string) => void
  private exitListener?: (event: { exitCode: number }) => void
  onData(listener: (data: string) => void) { this.dataListener = listener }
  onExit(listener: (event: { exitCode: number }) => void) { this.exitListener = listener }
  write(data: string) { this.written.push(data) }
  resize(cols: number, rows: number) { this.size = [cols, rows] }
  kill() {
    this.killed = true
    this.exitListener?.({ exitCode: 1 })
  }
  emit(data: string) { this.dataListener?.(data) }
  exit(code: number) { this.exitListener?.({ exitCode: code }) }
}

const request: ClaudeSessionRequest = {
  workspaceId: crypto.randomUUID(), tools: [], resume: false, dark: false, cols: 100, rows: 30, locale: 'en'
}

function setup(overrides: Partial<Parameters<typeof createClaudeTerminal>[0]> = {}) {
  const pty = new FakePty()
  const closeMcp = vi.fn(async () => {})
  const defaults = {
    settings: vi.fn(async () => ({ executable: 'C:\\claude.exe', configDir: 'C:\\app\\claude-home' })),
    authenticate: vi.fn<(executable: string, env: NodeJS.ProcessEnv) => Promise<ClaudeAuth>>(async () => 'ready'),
    confirmTools: vi.fn(async () => true),
    prepareWorkspace: vi.fn(async (id: string) => 'C:\\app\\claude-sessions\\' + id),
    openMcp: vi.fn(async () => ({ url: 'http://127.0.0.1:4100/mcp', token: 'grant-token', close: closeMcp })),
    spawn: vi.fn(async (): Promise<Pty> => pty)
  }
  const deps = { ...defaults, ...overrides } as typeof defaults
  const sink = { output: vi.fn(), exit: vi.fn() }
  return { terminal: createClaudeTerminal(deps), deps, pty, sink, closeMcp }
}

describe('createClaudeTerminal', () => {
  it('starts in the workspace folder and forwards output, input and resize', async () => {
    const { terminal, deps, pty, sink } = setup()
    const id = crypto.randomUUID()
    await expect(terminal.start(id, request, sink)).resolves.toBe('started')
    expect(deps.spawn).toHaveBeenCalledWith('C:\\claude.exe', claudeArgs(undefined, false, false), expect.objectContaining({
      cwd: 'C:\\app\\claude-sessions\\' + request.workspaceId, cols: 100, rows: 30
    }))
    expect(deps.confirmTools).not.toHaveBeenCalled()
    expect(deps.openMcp).not.toHaveBeenCalled()
    pty.emit('hello')
    expect(sink.output).toHaveBeenCalledWith('hello')
    terminal.write(id, 'hi\r')
    terminal.resize(id, 120, 40)
    expect(pty.written).toEqual(['hi\r'])
    expect(pty.size).toEqual([120, 40])
  })

  it('ignores input for another session ID', async () => {
    const { terminal, pty, sink } = setup()
    await terminal.start(crypto.randomUUID(), request, sink)
    terminal.write(crypto.randomUUID(), 'x')
    terminal.end(crypto.randomUUID())
    expect(pty.written).toEqual([])
    expect(pty.killed).toBe(false)
  })

  it.each(['authentication_required', 'unavailable'] as const)('does not spawn when sign-in is %s', async (auth) => {
    const { terminal, deps, sink } = setup({ authenticate: vi.fn(async () => auth) })
    await expect(terminal.start(crypto.randomUUID(), request, sink)).resolves.toBe(auth)
    expect(deps.spawn).not.toHaveBeenCalled()
    // The slot is free again.
    await expect(terminal.start(crypto.randomUUID(), request, sink)).resolves.toBe(auth)
  })

  it('checks sign-in without the grant token', async () => {
    const { terminal, deps, sink } = setup()
    await terminal.start(crypto.randomUUID(), { ...request, tools: ['get_workspace'] }, sink)
    expect(deps.authenticate.mock.calls[0]![1]).not.toHaveProperty(MCP_TOKEN_VARIABLE)
  })

  it('reports not_configured before an executable is chosen', async () => {
    const { terminal, sink } = setup({ settings: vi.fn(async () => null) })
    await expect(terminal.start(crypto.randomUUID(), request, sink)).resolves.toBe('not_configured')
  })

  it('declines without opening MCP when the operator cancels the tool dialog', async () => {
    const { terminal, deps, sink } = setup({ confirmTools: vi.fn(async () => false) })
    await expect(terminal.start(crypto.randomUUID(), { ...request, tools: ['create_draft'] }, sink)).resolves.toBe('declined')
    expect(deps.openMcp).not.toHaveBeenCalled()
    expect(deps.spawn).not.toHaveBeenCalled()
  })

  it('passes the grant through the environment and closes it when the process exits', async () => {
    const { terminal, deps, pty, sink, closeMcp } = setup()
    const id = crypto.randomUUID()
    await terminal.start(id, { ...request, tools: ['get_workspace'], resume: true }, sink)
    expect(deps.openMcp).toHaveBeenCalledWith(request.workspaceId, ['get_workspace'])
    const [, args, options] = deps.spawn.mock.calls[0] as unknown as [string, string[], { env: NodeJS.ProcessEnv }]
    expect(args.join(' ')).not.toContain('grant-token')
    expect(args).toContain('--continue')
    expect(options.env[MCP_TOKEN_VARIABLE]).toBe('grant-token')
    expect(closeMcp).not.toHaveBeenCalled()
    pty.exit(0)
    expect(closeMcp).toHaveBeenCalledOnce()
    expect(sink.exit).toHaveBeenCalledWith(0)
  })

  it('runs one session at a time and frees the slot when it ends', async () => {
    const { terminal, pty, sink, closeMcp } = setup()
    const id = crypto.randomUUID()
    await terminal.start(id, { ...request, tools: ['get_workspace'] }, sink)
    await expect(terminal.start(crypto.randomUUID(), request, sink)).resolves.toBe('busy')
    terminal.end(id)
    expect(pty.killed).toBe(true)
    expect(closeMcp).toHaveBeenCalledOnce()
    await expect(terminal.start(crypto.randomUUID(), request, sink)).resolves.toBe('started')
  })

  it('cancels a session ended while the tool dialog is open, without opening MCP', async () => {
    let confirm!: (value: boolean) => void
    const { terminal, deps, sink } = setup({ confirmTools: vi.fn(() => new Promise<boolean>((resolve) => { confirm = resolve })) })
    const id = crypto.randomUUID()
    const started = terminal.start(id, { ...request, tools: ['get_workspace'] }, sink)
    await vi.waitFor(() => expect(deps.confirmTools).toHaveBeenCalled())
    terminal.end(id)
    confirm(true)
    await expect(started).resolves.toBe('cancelled')
    expect(deps.openMcp).not.toHaveBeenCalled()
    expect(deps.spawn).not.toHaveBeenCalled()
  })

  it('does not show the tool dialog for a session ended during the sign-in check', async () => {
    let signedIn!: (value: ClaudeAuth) => void
    const { terminal, deps, sink } = setup({ authenticate: vi.fn(() => new Promise<ClaudeAuth>((resolve) => { signedIn = resolve })) })
    const id = crypto.randomUUID()
    const started = terminal.start(id, { ...request, tools: ['get_workspace'] }, sink)
    await vi.waitFor(() => expect(deps.authenticate).toHaveBeenCalled())
    terminal.end(id)
    signedIn('ready')
    await expect(started).resolves.toBe('cancelled')
    expect(deps.confirmTools).not.toHaveBeenCalled()
  })

  it('kills a process whose session ended while it was spawning, and frees the slot', async () => {
    const pty = new FakePty()
    let spawned!: (value: Pty) => void
    const { terminal, deps, sink, closeMcp } = setup({ spawn: vi.fn(() => new Promise<Pty>((resolve) => { spawned = resolve })) })
    const id = crypto.randomUUID()
    const started = terminal.start(id, { ...request, tools: ['get_workspace'] }, sink)
    await vi.waitFor(() => expect(deps.spawn).toHaveBeenCalled())
    terminal.end(id)
    spawned(pty)
    await expect(started).resolves.toBe('cancelled')
    expect(pty.killed).toBe(true)
    expect(closeMcp).toHaveBeenCalledOnce()
    const next = terminal.start(crypto.randomUUID(), request, sink)
    await vi.waitFor(() => expect(deps.spawn).toHaveBeenCalledTimes(2))
    spawned(new FakePty())
    await expect(next).resolves.toBe('started')
  })

  it('closes the listener and frees the slot when the spawn fails', async () => {
    const { terminal, sink, closeMcp } = setup({ spawn: vi.fn(async () => { throw new Error('File not found') }) })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(terminal.start(crypto.randomUUID(), { ...request, tools: ['get_workspace'] }, sink)).resolves.toBe('unavailable')
    expect(closeMcp).toHaveBeenCalledOnce()
    await expect(terminal.start(crypto.randomUUID(), request, sink)).resolves.toBe('unavailable')
  })

  it('endAll stops the running session', async () => {
    const { terminal, pty, sink } = setup()
    await terminal.start(crypto.randomUUID(), request, sink)
    terminal.endAll()
    expect(pty.killed).toBe(true)
  })
})

// Opt-in, no inference: set SOCIALITH_TEST_CLAUDE_BIN to the native executable (docs/AGENT_RUNTIME.md).
const claudeBin = process.env['SOCIALITH_TEST_CLAUDE_BIN']
describe.skipIf(!claudeBin)('native Claude Code', () => {
  it('reports a fresh dedicated profile as signed out, even when the usual profile is signed in', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'socialith-claude-'))
    try {
      await expect(readClaudeAuth(claudeBin!, claudeEnv(dir))).resolves.toBe('authentication_required')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }, 30_000)
})
