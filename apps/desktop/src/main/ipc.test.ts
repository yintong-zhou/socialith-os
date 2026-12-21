// IPC boundary B1 (SECURITY.md §6, T2, T5): only the app's top frame gets through, and only with valid arguments.
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { createHandler, externalUrl, isTrustedSender } from './ipc'

const origins = ['app://renderer']
const top = (url: string) => ({ senderFrame: { url, parent: null } })

describe('isTrustedSender', () => {
  it('accepts the top frame of the app origin', () => {
    expect(isTrustedSender(top('app://renderer/index.html'), origins)).toBe(true)
    expect(isTrustedSender(top('http://localhost:5173/'), ['app://renderer', 'http://localhost:5173'])).toBe(true)
  })

  it.each([
    ['a subframe', { senderFrame: { url: 'app://renderer/index.html', parent: {} } }],
    ['a destroyed frame', { senderFrame: null }],
    ['another app host', top('app://other/index.html')],
    ['a file page', top('file:///C:/app/index.html')],
    ['a web page', top('https://example.com/')],
    ['the dev server when not allowed', top('http://localhost:5173/')],
    ['a malformed URL', top('not a url')]
  ])('rejects %s', (_name, event) => {
    expect(isTrustedSender(event, origins)).toBe(false)
  })
})

describe('createHandler', () => {
  const run = vi.fn((url: string) => url.length)
  const handler = createHandler(origins, z.tuple([z.string()]), run)

  it('runs with parsed arguments for a trusted sender', async () => {
    await expect(handler(top('app://renderer/index.html'), 'abc')).resolves.toBe(3)
  })

  it('refuses untrusted senders and invalid arguments before running', async () => {
    run.mockClear()
    await expect(handler(top('https://example.com/'), 'abc')).rejects.toThrow('Request refused')
    await expect(handler(top('app://renderer/index.html'), 42)).rejects.toThrow('Invalid request')
    await expect(handler(top('app://renderer/index.html'), 'a', 'extra')).rejects.toThrow('Invalid request')
    expect(run).not.toHaveBeenCalled()
  })

  it('hides internal errors', async () => {
    const failing = createHandler(origins, z.tuple([]), () => {
      throw new Error('C:\\Users\\secret\\path')
    })
    const result = failing(top('app://renderer/index.html'))
    await expect(result).rejects.toThrow(/^Request failed$/)
    await expect(result).rejects.not.toHaveProperty('cause')
  })

  it('omits frame URLs from rejected request logs', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await expect(handler(top('https://example.com/?ref=private'), 'abc')).rejects.toThrow('Request refused')
      expect(warn.mock.calls).toEqual([['IPC call refused']])
    } finally {
      warn.mockRestore()
    }
  })
})

describe('externalUrl', () => {
  it('accepts https and normalizes it', () => {
    expect(externalUrl.parse('https://www.instagram.com/socialith')).toBe('https://www.instagram.com/socialith')
    expect(externalUrl.parse('HTTPS://Example.com')).toBe('https://example.com/')
  })

  it.each([
    'http://example.com',
    'javascript:alert(1)',
    'file:///C:/Windows/win.ini',
    'ms-settings:privacy',
    'https://user:pass@example.com',
    `https://example.com/${'x'.repeat(2048)}`,
    'not a url'
  ])('rejects %s', (url) => {
    expect(externalUrl.safeParse(url).success).toBe(false)
  })
})
