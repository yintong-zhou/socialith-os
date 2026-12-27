// YIN-60: OpenRouter adapter. fetch is mocked; no request leaves the machine.
import { describe, expect, it, vi } from 'vitest'
import { isAllowedModel, listOpenRouterModels, MAX_OUTPUT_TOKENS, openRouterRunner, runOpenRouterStructured } from './openrouter'

const KEY = 'sk-or-v1-synthetic-secret-0123456789'
const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false }

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function mockFetch(response: Response | (() => Response)) {
  return vi.fn<typeof fetch>(async () => (typeof response === 'function' ? response() : response))
}

/** Never resolves until its signal aborts, then rejects as fetch does. */
function hangingFetch() {
  return vi.fn<typeof fetch>((_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
  }))
}

const model = (id: string, extra: Record<string, unknown> = {}) => ({
  id, name: id.toUpperCase(), context_length: 128000,
  pricing: { prompt: '0.0000001', completion: '0.0000004' },
  supported_parameters: ['response_format', 'structured_outputs'],
  endpoints: ['/api/v1/chat/completions'],
  ...extra
})

describe('listOpenRouterModels', () => {
  it('keeps chat models with structured output and known prices, sorted by name', async () => {
    const fetchFn = mockFetch(json({ data: [
      model('zeta/b'),
      model('alpha/a', { context_length: null }),
      model('~vendor/latest', { name: 'Vendor latest' }),
      model('plain/no-schema', { supported_parameters: ['response_format'] }),
      model('batch/only:batch', { endpoints: ['/api/v1/batches'] }),
      model('openrouter/auto', { pricing: { prompt: '-1', completion: '-1' } }),
      model('search/model:online'),
      { id: 'broken' },
      'not an object'
    ] }))
    const result = await listOpenRouterModels({ fetch: fetchFn })
    expect(result).toEqual({ status: 'completed', models: [
      { id: 'alpha/a', name: 'ALPHA/A', promptPrice: '0.0000001', completionPrice: '0.0000004', contextLength: null },
      { id: '~vendor/latest', name: 'Vendor latest', promptPrice: '0.0000001', completionPrice: '0.0000004', contextLength: 128000 },
      { id: 'zeta/b', name: 'ZETA/B', promptPrice: '0.0000001', completionPrice: '0.0000004', contextLength: 128000 }
    ] })
    const [url, init] = fetchFn.mock.calls[0]!
    expect(url).toBe('https://openrouter.ai/api/v1/models')
    expect(init?.headers).toBeUndefined()
  })

  it('maps HTTP and body failures to statuses', async () => {
    expect(await listOpenRouterModels({ fetch: mockFetch(json({}, 429)) })).toEqual({ status: 'rate_limited' })
    expect(await listOpenRouterModels({ fetch: mockFetch(json({ models: [] })) })).toEqual({ status: 'provider_error' })
    expect(await listOpenRouterModels({ fetch: mockFetch(new Response('<html>')) })).toEqual({ status: 'provider_error' })
    expect(await listOpenRouterModels({ fetch: vi.fn<typeof fetch>(async () => { throw new TypeError('fetch failed') }) }))
      .toEqual({ status: 'provider_error' })
  })
})

describe('runOpenRouterStructured', () => {
  const run = (fetchFn: typeof fetch, extra: Partial<Parameters<typeof runOpenRouterStructured>[0]> = {}) =>
    runOpenRouterStructured({ key: KEY, model: 'vendor/model', prompt: 'Rate this niche.', schema, fetch: fetchFn, ...extra })

  it('reports thinking only before a valid request, and honours cancellation from that step', async () => {
    const fetchFn = mockFetch(json({ choices: [{ message: { content: '{}' } }] }))
    const onStep = vi.fn()
    await run(fetchFn, { onStep, key: null })
    await run(fetchFn, { onStep, signal: AbortSignal.abort() })
    expect(onStep).not.toHaveBeenCalled()
    expect(fetchFn).not.toHaveBeenCalled()
    const controller = new AbortController()
    expect(await run(fetchFn, { signal: controller.signal, onStep: (step) => {
      expect(step).toBe('thinking')
      controller.abort()
    } })).toMatchObject({ status: 'cancelled' })
    expect(fetchFn).not.toHaveBeenCalled()
    expect(await run(fetchFn, { onStep })).toMatchObject({ status: 'completed' })
    expect(onStep.mock.calls).toEqual([['thinking']])
  })

  it('sends one strict json_schema request without tools or plugins and returns the answer and cost', async () => {
    const fetchFn = mockFetch(json({ choices: [{ message: { content: '{"ok":true}' } }], usage: { cost: 0.000484 } }))
    expect(await run(fetchFn, { schemaName: 'niche_score' })).toEqual({ status: 'completed', answer: '{"ok":true}', costUsd: '0.000484' })
    const [url, init] = fetchFn.mock.calls[0]!
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions')
    expect(init?.method).toBe('POST')
    expect(init?.headers).toEqual({ Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' })
    expect(JSON.parse(init?.body as string)).toEqual({
      model: 'vendor/model',
      messages: [{ role: 'user', content: 'Rate this niche.' }],
      response_format: { type: 'json_schema', json_schema: { name: 'niche_score', strict: true, schema } },
      provider: { require_parameters: true },
      max_tokens: MAX_OUTPUT_TOKENS,
      stream: false
    })
    expect(init?.redirect).toBe('error')
  })

  it('reports tiny costs as plain decimals and missing costs as null', async () => {
    const answer = { choices: [{ message: { content: '{}' } }] }
    expect((await run(mockFetch(json({ ...answer, usage: { cost: 1e-7 } })))).costUsd).toBe('0.0000001')
    expect((await run(mockFetch(json({ ...answer, usage: { cost: 0 } })))).costUsd).toBe('0')
    expect((await run(mockFetch(json({ ...answer, usage: { cost: -1 } })))).costUsd).toBeNull()
    expect((await run(mockFetch(json({ ...answer, usage: {} })))).costUsd).toBeNull()
    expect((await run(mockFetch(json(answer)))).costUsd).toBeNull()
    expect(await run(mockFetch(json({ ...answer, usage: { cost: '0.01' }, error: null }))))
      .toEqual({ status: 'completed', answer: '{}', costUsd: null })
    expect((await run(mockFetch(json({ ...answer, usage: 'odd' })))).status).toBe('completed')
  })

  it.each([
    [401, 'authentication_required'], [402, 'insufficient_credits'], [403, 'provider_error'], [408, 'timed_out'],
    [429, 'rate_limited'], [400, 'provider_error'], [502, 'provider_error'], [503, 'provider_error']
  ])('maps HTTP %i to %s', async (code, status) => {
    expect(await run(mockFetch(json({ error: { code, message: 'Echo ' + KEY } }, code)))).toEqual({ status, answer: '', costUsd: null })
  })

  it('reads a generation error from a 200 body', async () => {
    expect((await run(mockFetch(json({ error: { code: 402, message: 'no credits' } })))).status).toBe('insufficient_credits')
    expect((await run(mockFetch(json({ error: { message: 'provider failed' } })))).status).toBe('provider_error')
  })

  it.each([
    ['empty content', json({ choices: [{ message: { content: '' } }] })],
    ['null content', json({ choices: [{ message: { content: null } }] })],
    ['no choices', json({ choices: [] })],
    ['invalid body', json({ choices: 'nope' })],
    ['non-JSON body', new Response('<html>')]
  ])('returns provider_error for %s', async (_name, response) => {
    expect(await run(mockFetch(response))).toEqual({ status: 'provider_error', answer: '', costUsd: null })
  })

  it.each([
    ['empty content', { choices: [{ message: { content: '' } }] }],
    ['a generation error', { error: { code: 502 } }]
  ])('keeps the reported cost of a charged answer with %s', async (_name, body) => {
    expect(await run(mockFetch(json({ ...body, usage: { cost: 0.03 } })))).toEqual({ status: 'provider_error', answer: '', costUsd: '0.03' })
  })

  it('returns provider_error when the network fails', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => { throw new TypeError('fetch failed: Bearer ' + KEY) })
    expect(await run(fetchFn)).toEqual({ status: 'provider_error', answer: '', costUsd: null })
  })

  it('rejects missing keys, web-search models and bad input before any request', async () => {
    const fetchFn = mockFetch(json({}))
    expect((await run(fetchFn, { key: null })).status).toBe('not_configured')
    expect((await run(fetchFn, { key: '' })).status).toBe('not_configured')
    expect((await run(fetchFn, { model: 'vendor/model:online' })).status).toBe('configuration_rejected')
    expect((await run(fetchFn, { model: 'no-vendor' })).status).toBe('configuration_rejected')
    expect((await run(fetchFn, { schemaName: 'bad name' })).status).toBe('configuration_rejected')
    expect((await run(fetchFn, { prompt: '  ' })).status).toBe('configuration_rejected')
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('cancels with the caller signal, before or during the request', async () => {
    const before = new AbortController()
    before.abort()
    const unused = mockFetch(json({}))
    expect((await run(unused, { signal: before.signal })).status).toBe('cancelled')
    expect(unused).not.toHaveBeenCalled()

    const during = new AbortController()
    const pending = run(hangingFetch(), { signal: during.signal })
    during.abort()
    expect(await pending).toEqual({ status: 'cancelled', answer: '', costUsd: null })
  })

  it('times out', async () => {
    expect(await run(hangingFetch(), { timeoutMs: 20 })).toEqual({ status: 'timed_out', answer: '', costUsd: null })
  })

  it('never returns the key', async () => {
    const responses = [
      () => json({ choices: [{ message: { content: '{"ok":true}' } }] }),
      () => json({ error: { code: 401, message: 'Invalid key ' + KEY } }, 401),
      () => new Response('Bearer ' + KEY, { status: 500 })
    ]
    for (const response of responses) expect(JSON.stringify(await run(mockFetch(response)))).not.toContain(KEY)
  })
})

describe('openRouterRunner', () => {
  it('binds key and model to a StructuredRunner', async () => {
    const fetchFn = mockFetch(json({ choices: [{ message: { content: '{"ok":false}' } }] }))
    const runner = openRouterRunner({ key: KEY, model: 'vendor/model', fetch: fetchFn })
    expect(await runner('Prompt', schema)).toEqual({ status: 'completed', answer: '{"ok":false}', costUsd: null })
    expect(JSON.parse(fetchFn.mock.calls[0]![1]?.body as string).response_format.json_schema).toEqual({ name: 'result', strict: true, schema })
  })
})

describe('isAllowedModel', () => {
  it('accepts vendor IDs and latest aliases, rejects web search', () => {
    expect(isAllowedModel('anthropic/claude-opus-latest')).toBe(true)
    expect(isAllowedModel('~anthropic/claude-opus-latest')).toBe(true)
    expect(isAllowedModel('z-ai/glm-latest:free')).toBe(true)
    expect(isAllowedModel('openai/gpt:online')).toBe(false)
    expect(isAllowedModel('a/' + 'x'.repeat(100))).toBe(false)
  })
})
