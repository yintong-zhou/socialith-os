// ADR 0007: structured Claude Code runs. The process is mocked with messages recorded from Claude Code 2.1.355.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CodexModel } from '../../shared/content-fields'
import { claudeTurnArgs, runClaudeProtocol, runClaudeTurn } from './claude-turn'

type Message = { type: string; message?: { content: unknown } }
const efforts = ['low', 'high']
const rows: unknown[] = [
  { value: 'default', resolvedModel: 'claude-big-1', displayName: 'Default (recommended)', supportedEffortLevels: efforts },
  { value: 'big', resolvedModel: 'claude-big-1', displayName: 'Big 1', supportedEffortLevels: efforts },
  { value: 'claude-small-1', resolvedModel: 'claude-small-1', displayName: 'Small 1' },
  { value: 'odd', resolvedModel: 'not a model id', displayName: 'Odd' }
]
const result = (extra: object = {}) => ({ type: 'result', subtype: 'success', is_error: false, structured_output: { ok: true }, ...extra })

class FakeClaude extends EventEmitter {
  readonly pid = 1
  readonly stdin = new PassThrough()
  readonly stdout = new PassThrough()
  readonly stderr = new PassThrough()
  readonly sent: Message[] = []
  readonly kill = vi.fn(() => { queueMicrotask(() => this.emit('close', null)); return true })
  models = rows
  started = { type: 'system', subtype: 'init', tools: ['StructuredOutput'], apiKeySource: 'none' }
  /** What follows the prompt. */
  replies: object[] = [result()]

  constructor() {
    super()
    this.stdin.setEncoding('utf8').on('data', (line: string) => {
      const message = JSON.parse(line) as Message
      this.sent.push(message)
      queueMicrotask(() => {
        if (message.type === 'control_request') this.reply({ type: 'control_response', response: { subtype: 'success', response: { models: this.models } } })
        else for (const reply of [this.started, ...this.replies]) this.reply(reply)
      })
    })
    this.stdin.on('end', () => this.emit('close', 0))
  }
  reply(message: object) { this.stdout.write(JSON.stringify(message) + '\n') }
  get prompts() { return this.sent.filter(({ type }) => type === 'user').map(({ message }) => message?.content) }
}

function run(claude: FakeClaude, options: Partial<Parameters<typeof runClaudeProtocol>[1]> & { webSearch?: boolean } = {}) {
  const onAnswer = vi.fn()
  const onSearch = vi.fn()
  const { webSearch = false, ...rest } = options
  const status = runClaudeProtocol(claude as unknown as ChildProcessWithoutNullStreams, {
    prompt: 'Prompt', signal: new AbortController().signal, timeoutMs: 5_000,
    structured: { outputSchema: {}, webSearch, onAnswer, onSearch }, ...rest
  })
  return { status, onAnswer, onSearch }
}

afterEach(() => vi.useRealTimers())

describe('claudeTurnArgs', () => {
  const structured = { outputSchema: { $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object' }, webSearch: false, onAnswer: () => {} }
  const after = (args: string[], flag: string) => args[args.indexOf(flag) + 1]

  it('gives a run no tools, settings, MCP servers or saved session', () => {
    const args = claudeTurnArgs({ structured, model: 'claude-big-1', effort: 'high' })
    for (const flag of ['--safe-mode', '--restricted', '--strict-mcp-config', '--no-session-persistence']) expect(args).toContain(flag)
    expect([after(args, '--tools'), after(args, '--permission-mode'), after(args, '--model'), after(args, '--effort')]).toEqual(['', 'dontAsk', 'claude-big-1', 'high'])
    expect(args).not.toContain('--allowedTools')
    expect(args).not.toContain('--fallback-model')
    // Claude Code refuses the dialect key that z.toJSONSchema adds.
    expect(JSON.parse(after(args, '--json-schema')!)).toEqual({ type: 'object' })
  })

  it('allows only web search when the feature asks for it', () => {
    const args = claudeTurnArgs({ structured: { ...structured, webSearch: true } })
    expect([after(args, '--tools'), after(args, '--allowedTools')]).toEqual(['WebSearch', 'WebSearch'])
  })
})

describe('runClaudeProtocol', () => {
  it('reports search, thinking and structured answer steps without duplicating a query', async () => {
    const claude = new FakeClaude()
    claude.started = { ...claude.started, tools: ['StructuredOutput', 'WebSearch'] }
    claude.replies = [
      { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: { query: 'synthetic query' } }] } },
      { type: 'user', tool_use_result: { query: 'synthetic query', results: [] } },
      { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: { query: 42 } }] } },
      { type: 'assistant', message: null }, { type: 'future_message' },
      { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'StructuredOutput', input: { ok: true } }] } },
      { type: 'future_message' }, result()
    ]
    const onStep = vi.fn()
    expect(await run(claude, { webSearch: true, onStep }).status).toBe('completed')
    const changes = onStep.mock.calls.filter(([step, detail], i, calls) => detail || i === 0 || step !== calls[i - 1]?.[0])
    expect(changes).toEqual([['thinking'], ['searching', { query: 'synthetic query' }], ['thinking'], ['answering']])
    expect(onStep.mock.calls.filter(([, detail]) => detail?.query)).toHaveLength(1)
    expect(onStep.mock.calls.filter(([step]) => step === 'answering').length).toBeGreaterThan(1)
  })

  it('keeps searching until the last of the parallel searches has answered', async () => {
    const claude = new FakeClaude()
    claude.started = { ...claude.started, tools: ['StructuredOutput', 'WebSearch'] }
    const search = (query: string) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: { query } }] } })
    const found = { type: 'user', tool_use_result: { query: 'any', results: [] } }
    claude.replies = [search('first'), search('second'), found, search('third'), found, { type: 'rate_limit_event', rate_limit_info: { status: 'allowed' } }, found, result()]
    const onStep = vi.fn()
    expect(await run(claude, { webSearch: true, onStep }).status).toBe('completed')
    const steps = onStep.mock.calls.map(([step]) => step as string)
    expect(steps.filter((step, i) => step !== steps[i - 1])).toEqual(['thinking', 'searching', 'thinking', 'answering'])
    expect(onStep.mock.calls.flatMap(([, detail]) => detail?.query ?? [])).toEqual(['first', 'second', 'third'])
  })

  it('never fails a turn because a progress observer throws', async () => {
    expect(await run(new FakeClaude(), { onStep: () => { throw new Error('synthetic') } }).status).toBe('completed')
  })

  it('lists exact model ids without sending a prompt', async () => {
    const claude = new FakeClaude()
    let models: CodexModel[] = []
    const { status } = run(claude, { prompt: undefined, structured: undefined, onModels: (list) => { models = list } })
    expect(await status).toBe('ready')
    expect(models).toEqual([
      { id: 'claude-big-1', name: 'Big 1', isDefault: true, efforts, defaultEffort: null },
      { id: 'claude-small-1', name: 'Small 1', isDefault: false, efforts: [], defaultEffort: null }
    ])
    expect(claude.prompts).toEqual([])
  })

  it('returns the structured answer', async () => {
    const claude = new FakeClaude()
    const { status, onAnswer } = run(claude, { model: 'claude-big-1', effort: 'low' })
    expect(await status).toBe('completed')
    expect(onAnswer.mock.calls).toEqual([['{"ok":true}']])
    expect(claude.prompts).toEqual(['Prompt'])
    expect(claude.kill).not.toHaveBeenCalled()
  })

  it('attaches images as base64 blocks, and sends plain text without them', async () => {
    const plain = new FakeClaude()
    expect(await run(plain, { images: [] }).status).toBe('completed')
    expect(plain.prompts).toEqual(['Prompt'])

    const claude = new FakeClaude()
    expect(await run(claude, { images: [{ mime: 'image/jpeg', base64: 'AAAA' }] }).status).toBe('completed')
    expect(claude.sent.at(-1)).toEqual({ type: 'user', parent_tool_use_id: null, session_id: '', message: { role: 'user', content: [
      { type: 'text', text: 'Prompt' }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } }
    ] } })
  })

  it.each([
    ['completed', 'the echo of attached images', true, 0],
    ['protocol_error', 'the same line without images', false, 0],
    ['protocol_error', 'a line far beyond the attached images', true, 5 * 1024 * 1024]
  ])('ends as %s on %s', async (expected, _name, attach, extra) => {
    const images = Array.from({ length: 10 }, () => ({ mime: 'image/jpeg' as const, base64: 'A'.repeat(500_000) }))
    const claude = new FakeClaude()
    claude.replies = []
    const { status } = run(claude, attach ? { images } : {})
    await vi.waitFor(() => expect(claude.prompts).toHaveLength(1))
    // The end of the line comes separately: the limit applies to a line that is still open.
    claude.stdout.write(JSON.stringify({ type: 'user', message: { content: images }, extra: 'x'.repeat(extra) }))
    claude.stdout.write('\n')
    claude.reply(result())
    expect(await status).toBe(expected)
  })

  it.each([['claude-gone-1', undefined], ['claude-big-1', 'ultra'], ['claude-small-1', 'low']])(
    'refuses %s with effort %s before sending the prompt', async (model, effort) => {
      const claude = new FakeClaude()
      expect(await run(claude, { model, effort }).status).toBe('model_unavailable')
      expect(claude.prompts).toEqual([])
    })

  it('reports the pages of a web search', async () => {
    const claude = new FakeClaude()
    claude.started = { ...claude.started, tools: ['StructuredOutput', 'WebSearch'] }
    claude.replies = [
      { type: 'user', tool_use_result: { query: 'q', results: [{ content: [{ title: 'A', url: 'https://a.test/' }, { title: 'B', url: 'https://b.test/' }] }, 'A summary'] } },
      { type: 'user', tool_use_result: 'Structured output provided successfully' }, result()
    ]
    const { status, onSearch } = run(claude, { webSearch: true })
    expect(await status).toBe('completed')
    expect(onSearch.mock.calls).toEqual([[], ['https://a.test/'], ['https://b.test/']])
  })

  it.each([
    ['an unexpected tool', { tools: ['StructuredOutput', 'Bash'] }],
    ['web search that was not asked for', { tools: ['StructuredOutput', 'WebSearch'] }],
    ['an API key', { apiKeySource: 'ANTHROPIC_API_KEY' }]
  ])('stops a run that started with %s', async (_name, started) => {
    const claude = new FakeClaude()
    claude.started = { ...claude.started, ...started }
    const { status, onAnswer } = run(claude)
    expect(await status).toBe('configuration_rejected')
    expect(claude.kill).toHaveBeenCalled()
    expect(onAnswer).not.toHaveBeenCalled()
  })

  it.each([
    ['rate_limited', [{ type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } }, result({ is_error: true })]],
    ['rate_limited', [result({ is_error: true, api_error_status: 429 })]],
    ['authentication_required', [result({ is_error: true, api_error_status: 401 })]],
    ['failed', [result({ subtype: 'error_during_execution', is_error: true })]],
    ['failed', [result({ structured_output: undefined })]],
    ['protocol_error', [{ no: 'type' }]]
  ])('reports %s', async (expected, replies) => {
    const claude = new FakeClaude()
    claude.replies = replies
    const { status, onAnswer } = run(claude)
    expect(await status).toBe(expected)
    expect(onAnswer).not.toHaveBeenCalled()
  })

  it('kills the process on cancel and on timeout, so nothing keeps using the plan', async () => {
    const controller = new AbortController()
    const cancelled = new FakeClaude()
    cancelled.replies = []
    const { status } = run(cancelled, { signal: controller.signal })
    await vi.waitFor(() => expect(cancelled.prompts).toHaveLength(1))
    controller.abort()
    expect(await status).toBe('cancelled')
    expect(cancelled.kill).toHaveBeenCalledWith('SIGKILL')

    const slow = new FakeClaude()
    slow.replies = []
    expect(await run(slow, { timeoutMs: 20 }).status).toBe('timed_out')
    expect(slow.kill).toHaveBeenCalled()
  })

  it('tells a process that cannot start from one that stops halfway', async () => {
    const old = new FakeClaude()
    old.stdin.removeAllListeners('data')
    const { status } = run(old)
    old.emit('close', 1)
    expect(await status).toBe('unavailable')

    const crashed = new FakeClaude()
    crashed.replies = []
    const stopped = run(crashed).status
    await vi.waitFor(() => expect(crashed.prompts).toHaveLength(1))
    crashed.emit('close', 1)
    expect(await stopped).toBe('failed')

    const missing = spawn(join(tmpdir(), 'socialith-no-such-claude.exe'))
    expect(await run(missing as unknown as FakeClaude).status).toBe('unavailable')
  })
})

it('accepts neither MCP tools nor free-form prompts', async () => {
  const settings = { executable: 'claude.exe', configDir: '', cwd: '' }
  const observer = { onText: () => {}, signal: new AbortController().signal }
  const input = { workspaceId: crypto.randomUUID(), prompt: 'Hi', mcpTools: [] }
  expect(await runClaudeTurn(settings, input, observer)).toBe('configuration_rejected')
  expect(await runClaudeTurn(settings, { ...input, prompt: undefined, mcpTools: ['get_workspace'] }, observer)).toBe('configuration_rejected')
})

// Opt-in: a signed-out profile stops before any run. It starts no model.
it.runIf(process.env['SOCIALITH_TEST_CLAUDE_BIN'])('stops at the sign-in check on a fresh profile', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'socialith-claude-turn-'))
  try {
    expect(await runClaudeTurn({ executable: process.env['SOCIALITH_TEST_CLAUDE_BIN']!, configDir: folder, cwd: folder },
      { workspaceId: crypto.randomUUID(), mcpTools: [] }, { onText: () => {}, signal: new AbortController().signal })).toBe('authentication_required')
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
  }
}, 30_000)
