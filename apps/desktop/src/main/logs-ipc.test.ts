import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'

vi.mock('electron', () => ({ dialog: {} }))
const { setLockCheck } = await import('./ipc')
const { registerLogs } = await import('./logs-ipc')
const { createAppLog } = await import('./services/app-log')

const origin = 'app://renderer'
const event = { senderFrame: { url: origin + '/index.html', parent: null } }
const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>()
let folder: string

beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'socialith-logs-ipc-')) })
afterEach(() => { setLockCheck(() => false); rmSync(folder, { recursive: true, force: true }) })

it('returns entries without a path, tells unreadable from empty, and refuses strangers and a locked app', async () => {
  const log = createAppLog(folder)
  registerLogs({ handle: (channel: string, fn: never) => handlers.set(channel, fn) } as never, [origin], log)
  const read = (from: unknown = event) => handlers.get(IPC.readLogs)!(from)
  expect(await read()).toEqual({ entries: [], unreadable: false })
  log.record({ level: 'info', source: 'app', event: 'app_started' })
  const result = await read()
  expect(result).toEqual({ entries: [expect.objectContaining({ event: 'app_started' })], unreadable: false })
  expect(JSON.stringify(result)).not.toContain('socialith-logs-ipc-')

  await expect(read({ senderFrame: { url: 'https://example.com/', parent: null } })).rejects.toThrow('Request refused')
  setLockCheck(() => true)
  await expect(read()).rejects.toThrow('App locked')
  setLockCheck(() => false)

  rmSync(join(folder, 'logs'), { recursive: true })
  mkdirSync(join(folder, 'logs', 'app.jsonl'), { recursive: true })
  expect(await read()).toEqual({ entries: [], unreadable: true })
})
