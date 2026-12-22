import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatLogEntries, type LogInput } from '../../shared/logs'
import { McpStartupError } from '../mcp/http'
import { createAppLog, errorDetails, MAX_LOG_ENTRIES } from './app-log'
import { ServiceError } from './drafts'

const dataDir = () => mkdtempSync(join(tmpdir(), 'socialith-log-'))
const fileIn = (dir: string) => join(dir, 'logs', 'app.jsonl')
const started: LogInput = { level: 'info', source: 'app', event: 'app_started' }
const exited = (exitCode: number): LogInput => ({ level: 'error', source: 'renderer', event: 'renderer_gone', exitCode })

describe('app log', () => {
  it('reads back what it recorded, newest first', () => {
    const dir = dataDir()
    const log = createAppLog(dir)
    expect(readdirSync(dir)).toEqual([])
    log.record(started)
    log.record({ level: 'error', source: 'ipc', event: 'ipc_failed', channel: 'mcp:inspect', errorName: 'TypeError' })

    const { entries, unreadable } = createAppLog(dir).read()
    expect(unreadable).toBe(false)
    expect(entries).toEqual([
      expect.objectContaining({ level: 'error', source: 'ipc', event: 'ipc_failed', channel: 'mcp:inspect', errorName: 'TypeError' }),
      expect.objectContaining(started)
    ])
    expect(Math.abs(Date.now() - entries[0]!.time)).toBeLessThan(60_000)
    expect(log.read(1).entries).toEqual([entries[0]])
  })

  it('finds entries by id', () => {
    const log = createAppLog(dataDir())
    for (let code = 0; code < 4; code++) log.record(exited(code))
    const { entries } = log.read()
    const [newest, , older] = entries
    expect(log.find([older!.id, newest!.id, '00000000-0000-4000-8000-000000000000']).entries).toEqual([newest, older])
    expect(log.find([]).entries).toEqual([])
  })

  it('rotates into one file, stays within the cap and reads across both', () => {
    const dir = dataDir()
    const log = createAppLog(dir, { maxFileBytes: 1_000 })
    for (let code = 0; code < 50; code++) log.record(exited(code))

    const files = readdirSync(join(dir, 'logs')).sort()
    expect(files).toEqual(['app.1.jsonl', 'app.jsonl'])
    for (const file of files) expect(statSync(join(dir, 'logs', file)).size).toBeLessThanOrEqual(1_000)
    const codes = log.read().entries.map(({ exitCode }) => exitCode)
    const inCurrent = readFileSync(fileIn(dir), 'utf8').split('\n').filter(Boolean).length
    expect(codes.length).toBeGreaterThan(inCurrent)
    expect(codes).toEqual(Array.from({ length: codes.length }, (_, index) => 49 - index))
  })

  it('returns a bounded number of entries', () => {
    const dir = dataDir()
    const log = createAppLog(dir)
    log.record(started)
    appendFileSync(fileIn(dir), readFileSync(fileIn(dir), 'utf8').repeat(MAX_LOG_ENTRIES))
    expect(log.read(Number.MAX_SAFE_INTEGER).entries).toHaveLength(MAX_LOG_ENTRIES)
  })

  it('skips corrupt and invalid lines, and a torn line does not swallow the next entry', () => {
    const dir = dataDir()
    const log = createAppLog(dir)
    log.record(exited(1))
    const [entry] = log.read().entries
    appendFileSync(fileIn(dir), ['', 'not json', 'null', JSON.stringify({ ...entry, message: 'free text' }),
      JSON.stringify({ ...entry, event: 'unknown_event' }), JSON.stringify(entry).slice(0, 40)].join('\n'))
    log.record(exited(2))
    expect(log.read().entries.map(({ exitCode }) => exitCode)).toEqual([2, 1])
  })

  it('tells a missing log from an unreadable one', () => {
    const dir = dataDir()
    const log = createAppLog(dir)
    expect(log.read()).toEqual({ entries: [], unreadable: false })
    // A folder in place of the file cannot be read or appended to on any platform.
    mkdirSync(fileIn(dir), { recursive: true })
    expect(log.read()).toEqual({ entries: [], unreadable: true })
    expect(log.find(['x'])).toEqual({ entries: [], unreadable: true })
  })

  it('reports a file with no valid entry as unreadable, but not an empty one', () => {
    const dir = dataDir()
    const log = createAppLog(dir)
    log.record(started)
    writeFileSync(fileIn(dir), '\n')
    expect(log.read()).toEqual({ entries: [], unreadable: false })
    writeFileSync(fileIn(dir), '\0'.repeat(500))
    expect(log.read()).toEqual({ entries: [], unreadable: true })
    expect(log.find(['x'])).toEqual({ entries: [], unreadable: true })
    // Valid entries that were not asked for do not make the file unreadable.
    log.record(started)
    expect(log.find(['x'])).toEqual({ entries: [], unreadable: false })
  })

  it('never loads a file far above the cap, not even after rotation', () => {
    const dir = dataDir()
    const log = createAppLog(dir, { maxFileBytes: 1_000 })
    log.record(exited(1))
    appendFileSync(fileIn(dir), readFileSync(fileIn(dir), 'utf8').repeat(20))
    expect(log.read()).toEqual({ entries: [], unreadable: true })
    log.record(exited(2))
    expect(statSync(join(dir, 'logs', 'app.1.jsonl')).size).toBeGreaterThan(2_000)
    expect(log.read()).toEqual({ entries: [expect.objectContaining({ exitCode: 2 })], unreadable: true })
  })

  it('finds each id once, so a copied line does not hide a missing entry', () => {
    const dir = dataDir()
    const log = createAppLog(dir)
    log.record(exited(1))
    log.record(exited(2))
    const [second, first] = log.read().entries
    appendFileSync(fileIn(dir), ('\n' + JSON.stringify(second)).repeat(3))
    expect(log.find([first!.id, second!.id]).entries).toEqual([second, first])
    expect(log.find([second!.id, crypto.randomUUID()]).entries).toEqual([second])
  })

  describe('flood', () => {
    afterEach(() => vi.useRealTimers())

    it('keeps earlier entries and crash events, and records again in the next window', () => {
      vi.useFakeTimers({ toFake: ['performance'] })
      const log = createAppLog(dataDir())
      const refused: LogInput = { level: 'warning', source: 'ipc', event: 'ipc_invalid_request' }
      const count = (event: LogInput['event']) => log.read().entries.filter((entry) => entry.event === event).length
      log.record(started)
      for (let call = 0; call < 7_000; call++) log.record(refused)
      log.record({ level: 'error', source: 'app', event: 'unhandled_rejection' })
      log.record({ level: 'error', source: 'app', event: 'uncaught_exception' })
      log.record(exited(1))
      expect(log.read().entries.at(-1)).toMatchObject(started)
      expect(count('ipc_invalid_request')).toBe(59)
      expect([count('uncaught_exception'), count('renderer_gone'), count('unhandled_rejection')]).toEqual([1, 1, 0])

      vi.advanceTimersByTime(60_000)
      log.record(refused)
      expect(count('ipc_invalid_request')).toBe(60)
    })
  })

  it('swallows write failures', () => {
    const blockedFolder = dataDir()
    writeFileSync(join(blockedFolder, 'logs'), '')
    expect(() => createAppLog(blockedFolder).record(started)).not.toThrow()

    const blockedRotation = dataDir()
    const log = createAppLog(blockedRotation, { maxFileBytes: 200 })
    mkdirSync(join(blockedRotation, 'logs', 'app.1.jsonl', 'occupied'), { recursive: true })
    for (let code = 0; code < 10; code++) expect(() => log.record(exited(code))).not.toThrow()
    expect(statSync(fileIn(blockedRotation)).size).toBeLessThanOrEqual(200)

    expect(() => log.record(undefined as unknown as LogInput)).not.toThrow()
  })
})

describe('errorDetails', () => {
  it('keeps the class and code, following the cause', () => {
    const refused = Object.assign(new Error('connect'), { code: 'ECONNREFUSED' })
    expect(errorDetails(new TypeError('fetch failed', { cause: refused }))).toEqual({ errorName: 'TypeError', errorCode: 'ECONNREFUSED' })
    expect(errorDetails(new ServiceError('CONFLICT', 'x'))).toEqual({ errorName: 'ServiceError', errorCode: 'CONFLICT' })
    // This class never sets `name`.
    expect(errorDetails(new McpStartupError('x'))).toEqual({ errorName: 'McpStartupError' })
    expect(errorDetails(AbortSignal.abort().reason)).toEqual({ errorName: 'AbortError' })
  })

  it('keeps the SQLite result code', () => {
    const client = new DatabaseSync(':memory:')
    let thrown: unknown
    try { client.exec('not sql') } catch (error) { thrown = error } finally { client.close() }
    expect(errorDetails(thrown)).toEqual({ errorName: 'Error', errorCode: 'ERR_SQLITE_ERROR', sqliteCode: 1 })
  })

  it('survives any thrown value', () => {
    const circular = new Error('x')
    circular.cause = circular
    expect(errorDetails(circular)).toEqual({ errorName: 'Error' })
    const hostile = new Proxy({}, { get: () => { throw new Error('trap') } })
    for (const value of [undefined, null, 'text', 42, Object.create(null), hostile]) {
      expect(errorDetails(value)).toEqual({ errorName: 'Other' })
    }
  })
})

describe('private data', () => {
  const secrets = ['sk-or-v1-synthetic-0123456789', 'C:\\Users\\someone\\private', 'https://user:pass@example.com/x', 'someone@example.com', 'AcmeWorkspace']
  const expectClean = (text: string) => {
    for (const secret of secrets) {
      expect(text).not.toContain(secret)
      expect(text).not.toContain(JSON.stringify(secret).slice(1, -1))
    }
  }

  it.each(secrets)('never reaches the file or the AI text: %s', (secret) => {
    const dir = dataDir()
    const log = createAppLog(dir)
    const poison = { name: secret, code: secret, path: secret, errcode: secret, stack: secret }
    const error = Object.assign(new Error(secret), poison, { cause: Object.assign(new Error(secret), poison) })
    class Named extends Error {}
    Object.defineProperty(Named, 'name', { value: secret })

    log.record({ level: 'error', source: 'app', event: 'uncaught_exception', ...errorDetails(error) })
    log.record({ level: 'error', source: 'app', event: 'uncaught_exception', ...errorDetails(new Named(secret)) })
    log.record({ level: 'error', source: 'app', event: 'uncaught_exception', ...errorDetails(secret) })
    log.record({
      ...started, id: secret, message: secret, workspaceId: secret, channel: secret, status: secret, errorName: secret, errorCode: secret,
      sqliteCode: secret, processType: secret, goneReason: secret, exitCode: secret
    } as unknown as LogInput)
    log.record({ ...started, event: secret } as unknown as LogInput)

    const { entries } = log.read()
    // The events survive without the private values; only the one with an unknown event code is dropped.
    expect(entries.map(({ event }) => event)).toEqual(['app_started', 'uncaught_exception', 'uncaught_exception', 'uncaught_exception'])
    expectClean(readFileSync(fileIn(dir), 'utf8'))

    // A line edited by hand is not trusted either.
    appendFileSync(fileIn(dir), '\n' + JSON.stringify({ ...entries[0], message: secret }))
    expect(log.read().entries).toEqual(entries)
    expectClean(formatLogEntries(log.read().entries))
    expect(existsSync(join(dir, 'logs', 'app.1.jsonl'))).toBe(false)
  })
})
