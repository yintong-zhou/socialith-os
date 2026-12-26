import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { z } from 'zod'
import type { CodexTurnStatus } from '../../shared/agent'
import type { RunStep } from '../../shared/activity'
import { codexProblem } from '../../shared/ai-defaults'
import { codexEffort, codexModelId, type CodexModel } from '../../shared/content-fields'
import { claudeEnv, readClaudeAuth } from './claude'
import { lineLimit, type StructuredTurn } from './codex-protocol'
import type { TurnInput, TurnObserver } from './sessions'

/**
 * One structured Claude Code run on the operator's own subscription (ADR 0007). The official CLI runs in print mode on the
 * dedicated profile: the app never reads its credentials, and the environment allowlist keeps API keys out.
 */

/** `cwd` is an empty folder of the app, so no project file reaches the run. */
export type ClaudeTurnSettings = { executable: string; configDir: string; cwd: string }

const MAX_LINE_LENGTH = 4 * 1024 * 1024
const EXIT_GRACE_MS = 2_000
const SYSTEM_PROMPT = 'Follow the user message and answer only with the requested structured data.'
const ANSWER_TOOL = 'StructuredOutput'
const SEARCH_TOOL = 'WebSearch'

/**
 * No customizations, settings files, MCP servers, commands or saved session, and no tool except web search when asked for.
 * `dontAsk` denies anything that would prompt. The prompt goes to stdin: other processes can read arguments.
 */
export function claudeTurnArgs({ structured, model, effort }: { structured?: StructuredTurn; model?: string; effort?: string }): string[] {
  return [
    '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--safe-mode', '--restricted', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence',
    '--permission-mode', 'dontAsk', '--system-prompt', SYSTEM_PROMPT,
    ...(structured?.webSearch ? ['--tools', SEARCH_TOOL, '--allowedTools', SEARCH_TOOL] : ['--tools', '']),
    // The CLI rejects a schema with the `$schema` dialect key.
    ...(structured ? ['--json-schema', JSON.stringify({ ...structured.outputSchema, $schema: undefined })] : []),
    ...(model ? ['--model', model] : []),
    ...(effort ? ['--effort', effort] : [])
  ]
}

const messageSchema = z.object({ type: z.string(), subtype: z.string().optional() })
const initializedSchema = z.object({ response: z.object({
  subtype: z.literal('success'), response: z.object({ models: z.array(z.unknown()) })
}) })
const modelRow = z.object({
  value: z.string(), resolvedModel: codexModelId, displayName: z.string().trim().min(1).max(200),
  supportedEffortLevels: z.array(codexEffort).default([])
})
const startedSchema = z.object({ tools: z.array(z.string()), apiKeySource: z.string() })
const searchSchema = z.object({ tool_use_result: z.object({ query: z.string(), results: z.array(z.unknown()) }) })
const searchHits = z.object({ content: z.array(z.object({ url: z.string() })) })
const assistantContent = z.object({ message: z.object({ content: z.array(z.unknown()) }) })
const toolUse = z.object({ type: z.literal('tool_use'), name: z.string(), input: z.unknown() })
const searchInput = z.object({ query: z.string() })
const toolResult = z.object({ tool_use_result: z.unknown() })
const resultSchema = z.object({
  subtype: z.string(), is_error: z.boolean(), api_error_status: z.number().nullish(), structured_output: z.unknown().optional()
})
const limitSchema = z.object({ rate_limit_info: z.object({ status: z.string() }) })

/**
 * Exact model IDs instead of aliases, so a saved choice never moves to another model by itself. The CLI's `default` row only
 * marks which one it recommends.
 */
function readModels(rows: unknown[]): CodexModel[] {
  const parsed = rows.flatMap((row) => modelRow.safeParse(row).data ?? [])
  const recommended = parsed.find(({ value }) => value === 'default')?.resolvedModel
  const models = new Map<string, CodexModel>()
  for (const { value, resolvedModel: id, displayName: name, supportedEffortLevels: efforts } of parsed) {
    if (value !== 'default' && !models.has(id)) models.set(id, { id, name, isDefault: id === recommended, efforts, defaultEffort: null })
  }
  return [...models.values()]
}

type ProtocolOptions = Omit<TurnObserver, 'onText'> & Pick<TurnInput, 'prompt' | 'images' | 'model' | 'effort'> & { timeoutMs: number }

/** Resolves when the process has closed. Every outcome but a finished run kills it, so nothing keeps using the plan. */
export function runClaudeProtocol(
  child: ChildProcessWithoutNullStreams, { prompt, images, model, effort, structured, signal, timeoutMs, onModels, onStep }: ProtocolOptions
): Promise<CodexTurnStatus> {
  return new Promise((resolve) => {
    const maxLineLength = lineLimit(MAX_LINE_LENGTH, images)
    let status: CodexTurnStatus | undefined
    let initialized = false
    let limited = false
    let buffer = ''
    let exitTimer: NodeJS.Timeout | undefined
    let step: RunStep | undefined
    /** Claude Code searches in parallel and answers each search with its own message. */
    let searches = 0

    function progress(value: unknown): void {
      const message = messageSchema.safeParse(value).data
      if (!message || !step) return
      const blocks = message.type === 'assistant' ? assistantContent.safeParse(value).data?.message.content ?? [] : []
      for (const block of blocks) {
        const tool = toolUse.safeParse(block).data
        if (tool?.name === SEARCH_TOOL && structured?.webSearch) {
          searches++
          const input = searchInput.safeParse(tool.input).data
          if (input) { step = 'searching'; onStep?.(step, { query: input.query }) }
        } else if (tool?.name === ANSWER_TOOL) step = 'answering'
      }
      if (message.type === 'user' && toolResult.safeParse(value).success) {
        searches = Math.max(0, searches - 1)
        if (step === 'searching' && !searches) step = 'thinking'
      }
      if (message.type === 'result' && resultSchema.safeParse(value).data?.structured_output !== undefined) step = 'answering'
      onStep?.(step)
    }

    const kill = () => {
      child.kill('SIGKILL')
      child.stdin.destroy()
      child.stdout.destroy()
      child.stderr.destroy()
    }
    const finish = (value: CodexTurnStatus) => {
      if (status) return
      status = value
      clearTimeout(deadline)
      buffer = ''
      if (value !== 'completed' && value !== 'ready') return kill()
      child.stdin.end()
      exitTimer = setTimeout(kill, EXIT_GRACE_MS)
    }
    const send = (message: object) => child.stdin.write(JSON.stringify(message) + '\n')
    const abort = () => finish('cancelled')
    const deadline = setTimeout(() => finish('timed_out'), timeoutMs)

    function onInitialized(value: unknown): void {
      const parsed = initializedSchema.safeParse(value)
      const models = parsed.success ? readModels(parsed.data.response.response.models) : []
      if (models.length === 0) return finish('protocol_error')
      initialized = true
      if (prompt === undefined) {
        onModels?.(models)
        return finish('ready')
      }
      // An explicit choice is checked before the prompt is sent. There is no fallback to another model or effort.
      if (model && codexProblem(models, model, effort)) return finish('model_unavailable')
      const content = images?.length ? [
        { type: 'text', text: prompt },
        ...images.map(({ mime, base64 }) => ({ type: 'image', source: { type: 'base64', media_type: mime, data: base64 } }))
      ] : prompt
      send({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null, session_id: '' })
      step = 'thinking'
      try { onStep?.(step) } catch { /* Progress must never fail a turn. */ }
    }

    function onMessage(value: unknown): void {
      try { progress(value) } catch { /* Progress must never fail a turn. */ }
      const { type, subtype } = messageSchema.parse(value)
      if (type === 'control_response') {
        if (!initialized) onInitialized(value)
      } else if (type === 'system' && subtype === 'init') {
        const { tools, apiKeySource } = startedSchema.parse(value)
        const allowed = structured?.webSearch ? [ANSWER_TOOL, SEARCH_TOOL] : [ANSWER_TOOL]
        if (apiKeySource !== 'none' || tools.some((tool) => !allowed.includes(tool))) finish('configuration_rejected')
      } else if (type === 'rate_limit_event') {
        limited = limitSchema.safeParse(value).data?.rate_limit_info.status === 'rejected'
      } else if (type === 'user' && structured?.webSearch) {
        const search = searchSchema.safeParse(value)
        if (!search.success) return
        structured.onSearch?.()
        for (const entry of search.data.tool_use_result.results) {
          for (const { url } of searchHits.safeParse(entry).data?.content ?? []) structured.onSearch?.(url)
        }
      } else if (type === 'result') {
        const result = resultSchema.parse(value)
        if (result.subtype === 'success' && !result.is_error && result.structured_output !== undefined) {
          structured?.onAnswer(JSON.stringify(result.structured_output))
          finish('completed')
        } else if (limited || result.api_error_status === 429) finish('rate_limited')
        else if (result.api_error_status === 401) finish('authentication_required')
        else finish('failed')
      }
    }

    child.once('close', () => {
      clearTimeout(deadline)
      clearTimeout(exitTimer)
      signal?.removeEventListener('abort', abort)
      // Closed before the handshake: an executable that is not Claude Code, or a version without these options.
      resolve(status ?? (initialized ? 'failed' : 'unavailable'))
    })
    child.on('error', () => {
      finish('unavailable')
      // A process that never started may not emit `close`.
      if (child.pid === undefined) child.emit('close', null)
    })
    child.stdin.on('error', () => {})
    child.stdout.on('error', () => finish('protocol_error'))
    child.stderr.on('error', () => {})
    // Never logged: it can hold paths or account details (SECURITY.md §6, rule 5).
    child.stderr.resume()
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      if (status) return
      buffer += chunk
      let newline: number
      while (!status && (newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline).trim()
        buffer = buffer.slice(newline + 1)
        if (!line) continue
        try {
          onMessage(JSON.parse(line))
        } catch {
          finish('protocol_error')
        }
      }
      if (!status && buffer.length > maxLineLength) finish('protocol_error')
    })
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) return abort()
    // Answers with the models this account can use. It runs no model.
    send({ type: 'control_request', request_id: 'initialize', request: { subtype: 'initialize' } })
  })
}

/** Main-process entry point. Only structured runs without MCP tools exist: the terminal covers the rest (ADR 0005). */
export async function runClaudeTurn(
  { executable, configDir, cwd }: ClaudeTurnSettings, { prompt, images, mcpTools, model, effort, timeoutMs = 120_000 }: TurnInput,
  { signal, structured, onModels, onStep }: TurnObserver
): Promise<CodexTurnStatus> {
  if (mcpTools.length > 0 || (prompt !== undefined && !structured)) return 'configuration_rejected'
  if (signal.aborted) return 'cancelled'
  const env = claudeEnv(configDir)
  const auth = await readClaudeAuth(executable, env)
  if (signal.aborted) return 'cancelled'
  if (auth !== 'ready') return auth
  const child = spawn(executable, claudeTurnArgs({ structured, model, effort }), { cwd, env, shell: false, windowsHide: true })
  return runClaudeProtocol(child, { prompt, images, model, effort, structured, signal, timeoutMs, onModels, onStep })
}
