import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { z } from 'zod'
import type { CodexTurnStatus } from '../../shared/agent'
import type { ReportStep, RunStep, RunStepDetail } from '../../shared/activity'
import { codexProblem } from '../../shared/ai-defaults'
import type { CodexModel } from '../../shared/content-fields'
import type { PromptImage } from './sessions'

export type { CodexTurnStatus }

const MAX_LINE_LENGTH = 1024 * 1024
const STOP_GRACE_MS = 1_000
/** The largest image a turn can return, decoded. Codex returns about 3 MB. */
export const MAX_IMAGE_BYTES = 16 * 1024 * 1024

/** On by default: a text turn could make an image, use plan quota for it and leave a file in the profile. Only an image turn has it (ADR 0011). */
export const IMAGE_FEATURE = 'image_generation'
export const DISABLED_FEATURES = [
  'apps', 'plugins', 'hooks', 'shell_tool', 'shell_snapshot', 'view_image', IMAGE_FEATURE,
  'browser_use', 'in_app_browser', 'computer_use', 'skill_mcp_dependency_install', 'fast_mode'
]
export const MCP_TOKEN_VARIABLE = 'SOCIALITH_AGENT_MCP_TOKEN'

const messageSchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  method: z.string().optional(),
  params: z.unknown().optional(),
  result: z.unknown().optional(),
  error: z.unknown().optional()
})
const accountSchema = z.object({ account: z.object({ type: z.string() }).nullable() })
const configSchema = z.object({ config: z.object({
  model_provider: z.literal('openai'),
  forced_login_method: z.literal('chatgpt'),
  cli_auth_credentials_store: z.literal('keyring'),
  web_search: z.enum(['disabled', 'cached']),
  features: z.record(z.string(), z.unknown()),
  mcp_servers: z.record(z.string(), z.unknown()).nullish()
}) })
const mcpServerSchema = z.object({
  url: z.string(),
  bearer_token_env_var: z.literal(MCP_TOKEN_VARIABLE),
  enabled: z.literal(true),
  required: z.literal(true)
})
const threadSchema = z.object({
  thread: z.object({ id: z.string().min(1), ephemeral: z.literal(true), modelProvider: z.literal('openai') }),
  approvalPolicy: z.literal('never'),
  approvalsReviewer: z.literal('user'),
  sandbox: z.object({ type: z.literal('readOnly') })
})
const turnSchema = z.object({ turn: z.object({ id: z.string().min(1) }) })
const turnEventSchema = turnSchema.extend({ threadId: z.string() })
const completedSchema = turnEventSchema.extend({
  turn: z.object({ id: z.string(), status: z.enum(['completed', 'failed', 'interrupted']) })
})
const deltaSchema = z.object({ threadId: z.string(), turnId: z.string(), itemId: z.string().optional(), delta: z.string() })

type StopStatus = 'cancelled' | 'timed_out'

/** A turn whose final answer must match a JSON schema (YIN-65 research, YIN-64 content fields). */
export interface StructuredTurn {
  outputSchema: object
  /** Cached web search. Otherwise the turn requires search to be disabled. */
  webSearch: boolean
  onSearch?: (pageUrl?: string) => void
  onAnswer: (text: string) => void
}

/** A turn that may use the image tool, and no other (YIN-76, ADR 0011). */
export interface ImageTurn {
  /** Untrusted base64. Called for each image: the last one counts. Never called for what the model only says it made. */
  onImage: (base64: string) => void
}

const modelListSchema = z.object({ data: z.array(z.object({
  id: z.string().min(1), displayName: z.string(), hidden: z.boolean(), isDefault: z.boolean(),
  defaultReasoningEffort: z.string().min(1),
  supportedReasoningEfforts: z.array(z.object({ reasoningEffort: z.string().min(1) })),
  inputModalities: z.array(z.string()).optional()
})) })

const completedItem = z.object({
  threadId: z.string(), turnId: z.string(),
  item: z.object({
    type: z.string(), text: z.string().optional(), phase: z.string().nullish(),
    action: z.object({ type: z.string(), url: z.string().nullish() }).nullish()
  })
})
const imageItem = z.object({ threadId: z.string(), turnId: z.string(), item: z.object({
  type: z.literal('imageGeneration'), result: z.string().optional(),
  failure: z.object({ type: z.string() }).nullish(), inputImages: z.array(z.unknown()).nullish()
}) })
// Fields from the CLI-generated ThreadItemsListResponse / WebSearchAction schema.
const progressItem = z.object({ threadId: z.string(), turnId: z.string(), item: z.object({
  id: z.string().optional(), type: z.string(), query: z.string().optional(), phase: z.string().nullish(),
  action: z.object({ type: z.string(), query: z.string().nullish(), queries: z.array(z.string()).nullish(), url: z.string().nullish() }).nullish()
}) })

interface TurnOptions {
  cwd: string
  mcpUrl?: string
  prompt?: string
  images?: PromptImage[]
  signal?: AbortSignal
  timeoutMs: number
  onText: (delta: string) => void
  structured?: StructuredTurn
  image?: ImageTurn
  /** The thread of the turn, as soon as it exists. */
  onThread?: (threadId: string) => void
  model?: string
  effort?: string
  /** On a check without a prompt, also lists the models the profile can use. */
  onModels?: (models: CodexModel[]) => void
  onStep?: ReportStep
}

/** The longest line a CLI may send. It can echo the user message, so attached images raise the limit by their own size. */
export function lineLimit(base: number, images: PromptImage[] = []): number {
  return images.reduce((limit, { base64 }) => limit + base64.length, base)
}

export function runCodexProtocol(child: ChildProcessWithoutNullStreams, options: TurnOptions): Promise<CodexTurnStatus> {
  return new Promise((resolve) => new CodexTurn(child, options, resolve).run())
}

class CodexTurn {
  private readonly pending = new Map<number, (result: unknown) => void>()
  private readonly maxLineLength: number
  private requestId = 0
  private buffer = ''
  private threadId: string | undefined
  private turnId: string | undefined
  private messageId: string | undefined
  private step: RunStep = 'thinking'
  private readonly searches = new Map<string, Set<string>>()
  private readonly commentaryItems = new Set<string>()
  private turnRequested = false
  private interruptSent = false
  private imageLimited = false
  private stopped: StopStatus | undefined
  private finished: CodexTurnStatus | undefined
  private deadline: NodeJS.Timeout | undefined
  private stopTimer: NodeJS.Timeout | undefined
  private killTimer: NodeJS.Timeout | undefined

  constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    private readonly options: TurnOptions,
    private readonly complete: (status: CodexTurnStatus) => void
  ) {
    // An image arrives in one line, as base64.
    this.maxLineLength = lineLimit(MAX_LINE_LENGTH + (options.image ? Math.ceil(MAX_IMAGE_BYTES / 3) * 4 : 0), options.images)
  }

  run(): void {
    this.child.once('close', (code) => this.onClose(code))
    this.child.on('error', () => this.finish('unavailable'))
    this.child.stdin.on('error', () => this.finish('failed'))
    this.child.stdout.on('error', () => this.finish('protocol_error'))
    this.child.stderr.on('error', () => this.finish('failed'))
    this.child.stderr.resume()
    this.child.stdout.setEncoding('utf8').on('data', (chunk: string) => this.onData(chunk))

    this.options.signal?.addEventListener('abort', this.onAbort, { once: true })
    if (this.options.signal?.aborted) this.onAbort()

    if (!this.finished) {
      this.deadline = setTimeout(() => this.stop('timed_out'), this.options.timeoutMs)
      this.request('initialize', { clientInfo: { name: 'socialithos', version: '0.1.0' } }, () => this.checkConfiguration())
    }
  }

  private onClose(code: number | null): void {
    clearTimeout(this.deadline)
    clearTimeout(this.stopTimer)
    clearTimeout(this.killTimer)
    this.options.signal?.removeEventListener('abort', this.onAbort)
    this.pending.clear()
    const status = this.stopped ?? this.finished ?? 'failed'
    this.finished = status
    const successful = status === 'completed' || status === 'ready'
    this.complete(successful && code !== 0 ? 'failed' : status)
  }

  private onData(chunk: string): void {
    if (this.finished) return
    this.buffer += chunk
    let newline: number
    // Looks for the end of a line only when one arrived: an image is a single line in many pieces.
    while (!this.finished && chunk.includes('\n') && (newline = this.buffer.indexOf('\n')) !== -1) {
      if (newline > this.maxLineLength) {
        this.finish('protocol_error')
        return
      }
      const line = this.buffer.slice(0, newline).trim()
      this.buffer = this.buffer.slice(newline + 1)
      if (!line) continue

      try {
        this.onMessage(JSON.parse(line))
      } catch {
        this.finish('protocol_error')
      }
    }
    if (!this.finished && this.buffer.length > this.maxLineLength) this.finish('protocol_error')
  }

  private onMessage(value: unknown): void {
    const message = messageSchema.parse(value)
    if (message.method && message.id !== undefined) {
      // The adapter never grants interactive approvals or supplies client-side tool results.
      this.send({ id: message.id, error: { code: -32601, message: 'Client request unsupported' } })
    } else if (typeof message.id === 'number') {
      const receive = this.pending.get(message.id)
      this.pending.delete(message.id)
      if (!receive) return
      if (message.error !== undefined) this.finish('failed')
      else receive(message.result)
    } else if (message.method) {
      this.onNotification(message.method, message.params)
    }
  }

  private checkConfiguration(): void {
    this.send({ method: 'initialized' })
    this.request('config/read', { cwd: this.options.cwd, includeLayers: false }, (result) => {
      const parsed = configSchema.safeParse(result)
      if (!parsed.success || parsed.data.config.web_search !== (this.options.structured?.webSearch ? 'cached' : 'disabled')
        || DISABLED_FEATURES.some((feature) => parsed.data.config.features[feature] !== (feature === IMAGE_FEATURE && this.options.image !== undefined))) {
        this.finish('configuration_rejected')
        return
      }
      const servers = Object.entries(parsed.data.config.mcp_servers ?? {})
      const [server] = servers
      const mcp = mcpServerSchema.safeParse(server?.[1])
      const matches = this.options.mcpUrl === undefined
        ? servers.length === 0
        : servers.length === 1 && server?.[0] === 'socialith' && mcp.success && mcp.data.url === this.options.mcpUrl
      if (matches) this.initializeAccount()
      else this.finish('configuration_rejected')
    })
  }

  private initializeAccount(): void {
    this.request('account/read', { refreshToken: false }, (result) => {
      const { account } = accountSchema.parse(result)
      if (account?.type !== 'chatgpt') {
        this.finish('authentication_required')
        return
      }
      const { prompt, model, effort, onModels } = this.options
      if (prompt === undefined) {
        if (onModels) this.listModels((models) => { onModels(models); this.finish('ready') })
        else this.finish('ready')
      } else if (model) {
        // An explicit choice is checked before any thread exists. There is no fallback to another model or effort.
        this.listModels((models) => {
          // Codex drops the images for a text-only model and answers anyway, as if it had seen them.
          const blind = this.options.images?.length && models.find(({ id }) => id === model)?.textOnly
          if (blind || codexProblem(models, model, effort)) this.finish('model_unavailable')
          else this.startThread(prompt)
        })
      } else {
        this.startThread(prompt)
      }
    })
  }

  private startThread(prompt: string): void {
    this.request('thread/start', {
      cwd: this.options.cwd,
      ephemeral: true,
      approvalPolicy: 'never',
      approvalsReviewer: 'user',
      sandbox: 'read-only'
    }, (result) => {
      const thread = threadSchema.safeParse(result)
      if (!thread.success) {
        this.finish('configuration_rejected')
        return
      }
      this.threadId = thread.data.thread.id
      this.options.onThread?.(this.threadId)
      this.turnRequested = true
      this.request('turn/start', {
        threadId: this.threadId,
        input: [
          { type: 'text', text: prompt },
          // A data URL shows the model the image without a file path or a file-reading tool.
          ...(this.options.images ?? []).map(({ mime, base64 }) => ({ type: 'image', url: `data:${mime};base64,${base64}` }))
        ],
        // Drop the `$schema` dialect key: structured output only needs the schema body.
        ...(this.options.structured && { outputSchema: { ...this.options.structured.outputSchema, $schema: undefined } }),
        ...(this.options.model && { model: this.options.model }),
        ...(this.options.effort && { effort: this.options.effort })
      }, (result) => this.acceptTurn(turnSchema.parse(result).turn.id))
      if (!this.stopped && !this.finished) this.report('thinking')
    })
  }

  // ponytail: first page only; add the cursor loop if a profile ever offers more than 100 models, because a model past it is refused.
  private listModels(receive: (models: CodexModel[]) => void): void {
    this.request('model/list', { includeHidden: false, limit: 100 }, (result) => {
      const parsed = modelListSchema.safeParse(result)
      if (!parsed.success) {
        this.finish('protocol_error')
        return
      }
      receive(parsed.data.data.filter((model) => !model.hidden).map((model) => ({
        id: model.id, name: model.displayName || model.id, isDefault: model.isDefault,
        efforts: model.supportedReasoningEfforts.map(({ reasoningEffort }) => reasoningEffort),
        defaultEffort: model.defaultReasoningEffort,
        ...(model.inputModalities && !model.inputModalities.includes('image') && { textOnly: true as const })
      })))
    })
  }

  private onNotification(method: string, value: unknown): void {
    if (!this.turnRequested) return
    try { this.progress(method, value) } catch { /* Progress must never fail a turn. */ }
    if (method === 'turn/started') {
      const event = turnEventSchema.parse(value)
      if (event.threadId === this.threadId) this.acceptTurn(event.turn.id)
    } else if (method === 'item/completed' && this.options.structured && !this.stopped) {
      const event = completedItem.safeParse(value)
      if (!event.success || event.data.threadId !== this.threadId || !this.acceptTurn(event.data.turnId)) return
      const { item } = event.data
      if (item.type === 'webSearch') {
        const page = item.action?.type === 'openPage' || item.action?.type === 'findInPage'
        this.options.structured.onSearch?.(page ? item.action?.url ?? undefined : undefined)
      }
      if (item.type === 'agentMessage' && item.phase !== 'commentary' && item.text !== undefined) {
        this.options.structured.onAnswer(item.text)
      }
    } else if (method === 'item/completed' && this.options.image && !this.stopped) {
      const event = imageItem.safeParse(value)
      if (!event.success || event.data.threadId !== this.threadId || !this.acceptTurn(event.data.turnId)) return
      const { result, failure, inputImages } = event.data.item
      // The app attaches its images as data. A file here means that the model made Codex read one from this computer.
      if (inputImages?.length) this.finish('protocol_error')
      else if (result) { this.imageLimited = false; this.options.image.onImage(result) }
      else if (failure?.type === 'usageLimitExceeded') this.imageLimited = true
    } else if (method === 'item/agentMessage/delta') {
      const event = deltaSchema.parse(value)
      if (event.threadId === this.threadId && this.acceptTurn(event.turnId) && !this.stopped) {
        // A turn can hold several agent messages. Keep them apart instead of running them together.
        const separator = this.messageId !== undefined && event.itemId !== undefined && event.itemId !== this.messageId ? '\n\n' : ''
        if (event.itemId !== undefined) this.messageId = event.itemId
        this.options.onText(separator + event.delta)
      }
    } else if (method === 'turn/completed') {
      const event = completedSchema.parse(value)
      if (event.threadId === this.threadId && this.acceptTurn(event.turn.id)) {
        this.finish(event.turn.status === 'interrupted' ? 'cancelled' : this.imageLimited ? 'rate_limited' : event.turn.status)
      }
    }
  }

  private report(step: RunStep, detail?: RunStepDetail): void {
    this.step = step
    try { this.options.onStep?.(step, detail) } catch { /* Progress must never fail a turn. */ }
  }

  private progress(method: string, value: unknown): void {
    if (this.stopped) return
    if (method === 'turn/started') {
      const event = turnEventSchema.safeParse(value).data
      if (event && event.threadId === this.threadId && this.acceptTurn(event.turn.id)) this.report(this.step)
    } else if (method === 'item/started' || method === 'item/completed') {
      const event = progressItem.safeParse(value).data
      if (!event || event.threadId !== this.threadId || !this.acceptTurn(event.turnId)) return
      const { item } = event
      if (item.type === 'webSearch' && this.options.structured?.webSearch) {
        const page = item.action?.type === 'openPage' || item.action?.type === 'findInPage'
        const queries = item.action?.queries?.length ? item.action.queries : [item.action?.query ?? item.query]
        const details = page ? [{ url: item.action?.url ?? undefined }] : queries.map((query) => ({ query }))
        const seen = item.id ? this.searches.get(item.id) ?? new Set<string>() : null
        for (const detail of details) {
          const text = JSON.stringify(detail)
          if (seen?.has(text) || (!item.id && method === 'item/started')) continue
          seen?.add(text)
          this.report('searching', detail)
        }
        if (item.id && seen) this.searches.set(item.id, seen)
        if (method === 'item/completed') this.report('thinking')
      } else {
        if (item.type === 'agentMessage' && item.id && item.phase === 'commentary') this.commentaryItems.add(item.id)
        const answer = method === 'item/completed' && item.type === 'agentMessage' && item.phase !== 'commentary'
        this.report(answer ? 'answering' : this.step)
      }
    } else if (method === 'item/agentMessage/delta') {
      const event = deltaSchema.safeParse(value).data
      if (event && event.threadId === this.threadId && this.acceptTurn(event.turnId)) {
        this.report(event.itemId && this.commentaryItems.has(event.itemId) ? this.step : 'answering')
      }
    }
  }

  private acceptTurn(id: string): boolean {
    if (this.turnId !== undefined && this.turnId !== id) return false
    this.turnId = id
    if (this.stopped && !this.interruptSent) {
      this.interruptSent = true
      this.request('turn/interrupt', { threadId: this.threadId, turnId: id }, () => {})
    }
    return true
  }

  private onAbort = (): void => this.stop('cancelled')

  private stop(status: StopStatus): void {
    if (this.finished || this.stopped) return
    this.stopped = status
    if (!this.turnRequested) {
      this.finish(status)
      return
    }
    if (this.turnId !== undefined) this.acceptTurn(this.turnId)
    this.stopTimer = setTimeout(() => this.finish(status), STOP_GRACE_MS)
  }

  private request(method: string, params: object, receive: (result: unknown) => void): void {
    const id = ++this.requestId
    this.pending.set(id, receive)
    this.send({ id, method, params })
  }

  private send(message: object): void {
    this.child.stdin.write(JSON.stringify(message) + '\n')
  }

  private finish(status: CodexTurnStatus): void {
    if (this.finished) return
    this.finished = status
    clearTimeout(this.deadline)
    clearTimeout(this.stopTimer)
    this.pending.clear()
    this.buffer = ''
    this.child.stdin.end()
    this.killTimer = setTimeout(() => {
      this.child.kill('SIGKILL')
      this.child.stdin.destroy()
      this.child.stdout.destroy()
      this.child.stderr.destroy()
    }, STOP_GRACE_MS)
  }
}
