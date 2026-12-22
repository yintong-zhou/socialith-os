import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DISABLED_FEATURES, MCP_TOKEN_VARIABLE, runCodexProtocol } from './codex-protocol'

interface Message {
  id?: number
  method?: string
  params?: Record<string, unknown>
}

const loopback = 'http://127.0.0.1:49199/mcp'
const threadId = 'thread-1'
const turnId = 'turn-1'

class FakeCodex extends EventEmitter {
  readonly stdin = new PassThrough()
  readonly stdout = new PassThrough()
  readonly stderr = new PassThrough()
  readonly requests: Message[] = []
  readonly kill = vi.fn(() => this.emit('close', null))
  accountType: string | null = 'chatgpt'
  mcpServers: Record<string, unknown> = {}
  onTurnStart: (message: Message) => void = () => {}
  replyToInterrupt = true
  closeOnEnd = true
  sandbox = 'readOnly'
  webSearch = 'disabled'
  models: unknown[] = []
  onModelList: (message: Message) => void = (message) => this.reply(message, { data: this.models, nextCursor: null })

  constructor() {
    super()
    this.stdin.setEncoding('utf8').on('data', (data: string) => {
      const message = JSON.parse(data) as Message
      this.requests.push(message)
      queueMicrotask(() => this.respond(message))
    })
    this.stdin.on('end', () => {
      if (this.closeOnEnd) this.emit('close', 0)
    })
  }

  get child(): ChildProcessWithoutNullStreams {
    return this as unknown as ChildProcessWithoutNullStreams
  }

  private respond(message: Message): void {
    switch (message.method) {
      case 'initialize':
        this.reply(message, {})
        break
      case 'config/read':
        this.reply(message, { config: {
          model_provider: 'openai',
          forced_login_method: 'chatgpt',
          web_search: this.webSearch,
          cli_auth_credentials_store: 'keyring',
          features: Object.fromEntries(DISABLED_FEATURES.map((feature) => [feature, false])),
          mcp_servers: this.mcpServers
        } })
        break
      case 'account/read':
        this.reply(message, { account: this.accountType === null ? null : { type: this.accountType } })
        break
      case 'thread/start':
        this.reply(message, {
          thread: { id: threadId, ephemeral: true, modelProvider: 'openai' },
          approvalPolicy: 'never',
          approvalsReviewer: 'user',
          sandbox: { type: this.sandbox }
        })
        break
      case 'turn/start':
        this.onTurnStart(message)
        break
      case 'model/list':
        this.onModelList(message)
        break
      case 'turn/interrupt':
        if (this.replyToInterrupt) {
          this.reply(message, {})
          this.complete('interrupted')
        }
        break
    }
  }

  reply(message: Message, result: unknown): void {
    this.emitMessage({ id: message.id, result })
  }

  emitMessage(message: object): void {
    this.stdout.write(JSON.stringify(message) + '\n')
  }

  delta(delta: string): void {
    this.emitMessage({ method: 'item/agentMessage/delta', params: { threadId, turnId, delta } })
  }

  complete(status = 'completed'): void {
    this.emitMessage({ method: 'turn/completed', params: { threadId, turn: { id: turnId, status } } })
  }
}

const listedModel = (id: string, hidden = false) => ({
  id, model: id, displayName: id.toUpperCase(), description: '', hidden, isDefault: id === 'a',
  defaultReasoningEffort: 'medium', supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'medium', description: '' }]
})

const run = (
  fake: FakeCodex,
  options: Partial<Parameters<typeof runCodexProtocol>[1]> = {}
) => runCodexProtocol(fake.child, { cwd: 'synthetic', prompt: 'Synthetic prompt', timeoutMs: 2000, onText: vi.fn(), ...options })

afterEach(() => vi.useRealTimers())

describe('Codex App Server protocol', () => {
  it('only enables cached search for research and uses final items from the same turn', async () => {
    const fake = new FakeCodex()
    const research = { outputSchema: { $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object', required: ['competitors'] }, webSearch: true, onSearch: vi.fn(), onAnswer: vi.fn() }
    fake.webSearch = 'cached'
    fake.onTurnStart = (request) => {
      expect(request.params?.outputSchema).toEqual({ type: 'object', required: ['competitors'] })
      fake.reply(request, { turn: { id: turnId } })
      const item = (data: object, owner = threadId) =>
        fake.emitMessage({ method: 'item/completed', params: { threadId: owner, turnId, item: data } })
      item({ type: 'webSearch' }, 'foreign')
      item({ type: 'webSearch', action: { type: 'openPage', url: 'https://example.test/guide' } })
      item({ type: 'agentMessage', phase: 'commentary', text: 'Working' })
      item({ type: 'agentMessage', phase: 'final_answer', text: 'answer' })
      fake.complete()
    }
    expect(await run(fake, { structured: research })).toBe('completed')
    expect(research.onSearch.mock.calls).toEqual([['https://example.test/guide']])
    expect(research.onAnswer.mock.calls).toEqual([['answer']])
  })

  it('rejects a chat turn when the profile has web search enabled', async () => {
    const fake = new FakeCodex()
    fake.webSearch = 'cached'
    expect(await run(fake)).toBe('configuration_rejected')
    expect(fake.requests.some((request) => request.method === 'turn/start')).toBe(false)
  })

  it('rejects a research turn with live search before sending the prompt', async () => {
    const fake = new FakeCodex()
    fake.webSearch = 'live'
    expect(await run(fake, { structured: { outputSchema: {}, webSearch: true, onAnswer: vi.fn() } })).toBe('configuration_rejected')
    expect(fake.requests.some((request) => request.method === 'turn/start')).toBe(false)
  })

  it('sends the schema, model and effort of a structured turn without web search', async () => {
    const fake = new FakeCodex()
    fake.models = [listedModel('gpt-synthetic')]
    const onAnswer = vi.fn()
    fake.onTurnStart = (request) => {
      expect(request.params).toMatchObject({ outputSchema: { type: 'object' }, model: 'gpt-synthetic', effort: 'low' })
      fake.reply(request, { turn: { id: turnId } })
      fake.emitMessage({ method: 'item/completed', params: { threadId, turnId, item: { type: 'agentMessage', text: '{}' } } })
      fake.complete()
    }
    const structured = { outputSchema: { type: 'object' }, webSearch: false, onAnswer }
    expect(await run(fake, { structured, model: 'gpt-synthetic', effort: 'low' })).toBe('completed')
    expect(onAnswer).toHaveBeenCalledWith('{}')
    // A profile with search disabled cannot serve a turn that asks for it, and vice versa.
    expect(await run(new FakeCodex(), { structured: { ...structured, webSearch: true } })).toBe('configuration_rejected')
  })

  it('lists visible models on a check without a prompt', async () => {
    const fake = new FakeCodex()
    fake.models = [listedModel('a'), listedModel('b', true)]
    const onModels = vi.fn()
    expect(await run(fake, { prompt: undefined, onModels })).toBe('ready')
    expect(onModels).toHaveBeenCalledWith([{ id: 'a', name: 'A', isDefault: true, efforts: ['low', 'medium'], defaultEffort: 'medium' }])
    expect(fake.requests.some((request) => request.method === 'thread/start')).toBe(false)

    const broken = new FakeCodex()
    broken.models = [{ id: 'x' }]
    expect(await run(broken, { prompt: undefined, onModels: vi.fn() })).toBe('protocol_error')
  })

  it.each([
    ['a missing model', { model: 'gone' }],
    ['a hidden model', { model: 'b' }],
    ['an unsupported effort', { model: 'a', effort: 'high' }]
  ])('refuses %s before starting a thread', async (_name, choice) => {
    const fake = new FakeCodex()
    fake.models = [listedModel('a'), listedModel('b', true)]
    expect(await run(fake, choice)).toBe('model_unavailable')
    expect(fake.requests.some(({ method }) => method === 'thread/start' || method === 'turn/start')).toBe(false)
  })

  it('checks a listed model on the same process, and asks for no list without an explicit model', async () => {
    const methods = async (choice: { model?: string }) => {
      const fake = new FakeCodex()
      fake.models = [listedModel('a')]
      fake.onTurnStart = () => fake.complete()
      expect(await run(fake, choice)).toBe('completed')
      return fake.requests.map(({ method }) => method).slice(-3)
    }
    expect(await methods({ model: 'a' })).toEqual(['model/list', 'thread/start', 'turn/start'])
    expect(await methods({})).toEqual(['account/read', 'thread/start', 'turn/start'])
  })

  it.each(['cancelled', 'timed_out'] as const)('starts no thread when the model list arrives after the turn is %s', async (status) => {
    vi.useFakeTimers()
    const fake = new FakeCodex()
    const abort = new AbortController()
    let pending: Message | undefined
    fake.closeOnEnd = false
    fake.onModelList = (message) => { pending = message }
    const result = run(fake, { model: 'a', signal: abort.signal, timeoutMs: 100 })
    await vi.advanceTimersByTimeAsync(50)
    if (!pending) throw new Error('model/list was not requested')
    if (status === 'cancelled') abort.abort()
    else await vi.advanceTimersByTimeAsync(100)

    // Input is closed by now, so a late request would show up only as a write.
    const write = vi.spyOn(fake.stdin, 'write')
    fake.reply(pending, { data: [listedModel('a')], nextCursor: null })
    await vi.advanceTimersByTimeAsync(10)
    fake.emit('close', 0)
    expect(await result).toBe(status)
    expect(write).not.toHaveBeenCalled()
    expect(fake.requests.some(({ method }) => method === 'thread/start')).toBe(false)
  })

  it('streams UTF-8 fragments before the start response and forwards only assistant text', async () => {
    const fake = new FakeCodex()
    const onText = vi.fn()
    fake.onTurnStart = (message) => {
      const record = Buffer.from(JSON.stringify({
        method: 'item/agentMessage/delta', params: { threadId, turnId, delta: 'caffè' }
      }) + '\n')
      const boundary = record.indexOf(Buffer.from('è')) + 1
      fake.stdout.write(record.subarray(0, boundary))
      fake.stdout.write(record.subarray(boundary))
      fake.emitMessage({ method: 'item/agentMessage/delta', params: { threadId: 'other', turnId, delta: 'foreign' } })
      fake.reply(message, { turn: { id: turnId } })
      fake.emitMessage({ method: 'item/commandExecution/requestApproval', id: 700 })
      fake.delta('!')
      fake.complete()
    }

    expect(await run(fake, { onText })).toBe('completed')
    expect(onText.mock.calls).toEqual([['caffè'], ['!']])
    expect(fake.requests).toContainEqual({ id: 700, error: { code: -32601, message: 'Client request unsupported' } })
    expect(fake.requests.find(({ method }) => method === 'thread/start')?.params)
      .toMatchObject({ ephemeral: true, approvalPolicy: 'never', approvalsReviewer: 'user', sandbox: 'read-only' })
  })

  it('separates consecutive agent messages in one turn', async () => {
    const fake = new FakeCodex()
    const onText = vi.fn()
    const message = (itemId: string, delta: string) =>
      fake.emitMessage({ method: 'item/agentMessage/delta', params: { threadId, turnId, itemId, delta } })
    fake.onTurnStart = (request) => {
      fake.reply(request, { turn: { id: turnId } })
      message('item-1', 'Checking')
      message('item-1', ' first.')
      message('item-2', 'Done.')
      fake.complete()
    }

    expect(await run(fake, { onText })).toBe('completed')
    expect(onText.mock.calls.flat().join('')).toBe('Checking first.\n\nDone.')
  })

  it('interrupts a turn when cancellation arrives before its id', async () => {
    const fake = new FakeCodex()
    const abort = new AbortController()
    const onText = vi.fn()
    fake.onTurnStart = (message) => {
      abort.abort()
      fake.delta('late')
      fake.reply(message, { turn: { id: turnId } })
    }

    expect(await run(fake, { signal: abort.signal, onText })).toBe('cancelled')
    expect(fake.requests.filter(({ method }) => method === 'turn/interrupt'))
      .toEqual([expect.objectContaining({ params: { threadId, turnId } })])
    expect(onText).not.toHaveBeenCalled()
  })

  it('terminates an unresponsive process after the turn deadline and grace periods', async () => {
    vi.useFakeTimers()
    const fake = new FakeCodex()
    fake.closeOnEnd = false
    fake.replyToInterrupt = false
    fake.onTurnStart = (message) => fake.reply(message, { turn: { id: turnId } })

    const result = run(fake, { timeoutMs: 100 })
    await vi.advanceTimersByTimeAsync(2100)
    expect(await result).toBe('timed_out')
    expect(fake.requests.some(({ method }) => method === 'turn/interrupt')).toBe(true)
    expect(fake.kill).toHaveBeenCalledOnce()
  })

  it.each([null, 'apiKey'])('stops before creating a thread for account type %s', async (accountType) => {
    const fake = new FakeCodex()
    fake.accountType = accountType
    expect(await run(fake)).toBe('authentication_required')
    expect(fake.requests.some(({ method }) => method === 'thread/start')).toBe(false)
  })

  it('can check a signed-in account without submitting a turn', async () => {
    const fake = new FakeCodex()
    expect(await run(fake, { prompt: undefined })).toBe('ready')
    expect(fake.requests.some(({ method }) => method === 'thread/start' || method === 'turn/start')).toBe(false)
  })

  it('refuses to submit input if the effective sandbox differs from the requested one', async () => {
    const fake = new FakeCodex()
    fake.sandbox = 'workspaceWrite'
    expect(await run(fake)).toBe('configuration_rejected')
    expect(fake.requests.some(({ method }) => method === 'turn/start')).toBe(false)
  })

  it('accepts a single MCP server only when it matches the opt-in endpoint', async () => {
    const fake = new FakeCodex()
    fake.mcpServers = {
      socialith: { url: loopback, bearer_token_env_var: MCP_TOKEN_VARIABLE, enabled: true, required: true }
    }
    fake.onTurnStart = () => fake.complete()
    expect(await run(fake, { mcpUrl: loopback })).toBe('completed')

    const unapproved = new FakeCodex()
    unapproved.mcpServers = fake.mcpServers
    expect(await run(unapproved)).toBe('configuration_rejected')
    expect(unapproved.requests.some(({ method }) => method === 'turn/start')).toBe(false)
  })

  it('stops on malformed output', async () => {
    const fake = new FakeCodex()
    fake.onTurnStart = () => fake.stdout.write('{invalid\n')
    expect(await run(fake)).toBe('protocol_error')
  })

  it('does not report success when the process exits without a completion event', async () => {
    const fake = new FakeCodex()
    fake.onTurnStart = () => fake.emit('close', 0)
    expect(await run(fake)).toBe('failed')
  })
})
