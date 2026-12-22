import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConfirmRequest } from '../shared/confirm'

const fake = vi.hoisted(() => {
  type Listener = (event: unknown, value?: unknown) => unknown
  const windows: FakeWindow[] = []
  let loadFails = false
  class FakeWindow {
    handlers = new Map<string, Listener>()
    events = new Map<string, (...input: unknown[]) => void>()
    destroyed = false
    shown = false
    size: number[] = []
    webContents = {
      ipc: {
        handle: (channel: string, listener: Listener) => { this.handlers.set(channel, listener) },
        on: (channel: string, listener: Listener) => { this.handlers.set(channel, listener) }
      },
      on: vi.fn(),
      once: (name: string, listener: (...input: unknown[]) => void) => { this.events.set(name, listener) },
      setWindowOpenHandler: vi.fn(),
      focus: vi.fn()
    }
    constructor(readonly options: Record<string, unknown>) { windows.push(this) }
    once(name: string, listener: (...input: unknown[]) => void): void { this.events.set(name, listener) }
    removeMenu(): void {}
    loadURL(): Promise<void> { return loadFails ? Promise.reject(new Error('ERR_FAILED')) : Promise.resolve() }
    setContentSize(width: number, height: number): void { this.size = [width, height] }
    setPosition(): void {}
    show(): void { this.shown = true }
    isDestroyed(): boolean { return this.destroyed }
    destroy(): void { this.destroyed = true; this.events.get('closed')?.() }
    send(channel: string, value?: unknown, senderFrame: unknown = { parent: null }): unknown {
      return this.handlers.get(channel)!({ senderFrame }, value)
    }
  }
  return { FakeWindow, windows, failLoad: (value: boolean) => { loadFails = value } }
})

vi.mock('electron', () => ({
  app: { isPackaged: true },
  BrowserWindow: fake.FakeWindow,
  screen: { getDisplayMatching: () => ({ workArea: { height: 700 } }) }
}))

const { confirmInApp } = await import('./confirm')

const request: ConfirmRequest = { title: 'T', message: 'M', detail: 'D', cancel: 'No', confirm: 'Yes', locale: 'en' }
const owner = () => ({
  isDestroyed: vi.fn(() => false),
  focus: vi.fn(),
  getBounds: () => ({ x: 0, y: 0, width: 1000, height: 800 }),
  webContents: { executeJavaScript: vi.fn(async () => 'light') }
})
type Owner = Parameters<typeof confirmInApp>[0]

async function start(parent = owner()) {
  const answered = confirmInApp(parent as unknown as Owner, request)
  const count = fake.windows.length
  await vi.waitFor(() => expect(fake.windows.length).toBe(count + 1))
  return { answered, window: fake.windows.at(-1)!, parent }
}

describe('confirmation window', () => {
  afterEach(() => {
    fake.failLoad(false)
    vi.useRealTimers()
  })

  it('is a sandboxed modal child in its own partition, and hands its page the request', async () => {
    const { answered, window, parent } = await start()
    expect(window.options).toMatchObject({
      parent, modal: true, show: false,
      webPreferences: { partition: 'confirmation', sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    expect(window.send('confirmation:read')).toEqual({ ...request, theme: 'light' })
    expect(window.send('confirmation:read', undefined, { parent: {} })).toBeNull()
    window.send('confirmation:ready', 5000)
    expect([window.shown, window.size]).toEqual([true, [480, 620]])
    window.send('confirmation:answer', true)
    await expect(answered).resolves.toBe(true)
    expect(parent.focus).toHaveBeenCalled()
  })

  it.each<[string, (window: InstanceType<typeof fake.FakeWindow>) => void]>([
    ['cancel', (window) => window.send('confirmation:answer', false)],
    ['an answer that is not the boolean true', (window) => window.send('confirmation:answer', 'true')],
    ['closing the window', (window) => window.destroy()],
    ['a crashed page', (window) => window.events.get('render-process-gone')!({}, { reason: 'crashed', exitCode: 1 })]
  ])('refuses on %s', async (_name, act) => {
    const { answered, window } = await start()
    act(window)
    await expect(answered).resolves.toBe(false)
  })

  it('ignores an answer from a subframe', async () => {
    const { answered, window } = await start()
    window.send('confirmation:answer', true, { parent: {} })
    window.send('confirmation:answer', true, null)
    expect(window.destroyed).toBe(false)
    window.destroy()
    await expect(answered).resolves.toBe(false)
  })

  it('refuses when the page does not load, or never reports itself', async () => {
    fake.failLoad(true)
    await expect((await start()).answered).resolves.toBe(false)
    fake.failLoad(false)
    vi.useFakeTimers()
    const answered = confirmInApp(owner() as unknown as Owner, request)
    await vi.advanceTimersByTimeAsync(10_000)
    await expect(answered).resolves.toBe(false)
  })

  it('refuses a second request while one is open, then accepts the next', async () => {
    const first = await start()
    const count = fake.windows.length
    await expect(confirmInApp(owner() as unknown as Owner, request)).resolves.toBe(false)
    expect(fake.windows.length).toBe(count)
    first.window.destroy()
    await first.answered
    const next = await start()
    next.window.send('confirmation:answer', true)
    await expect(next.answered).resolves.toBe(true)
  })

  it('refuses when the owner is gone by the time of the answer', async () => {
    const { answered, window, parent } = await start()
    parent.isDestroyed.mockReturnValue(true)
    window.send('confirmation:answer', true)
    await expect(answered).resolves.toBe(false)
  })
})
