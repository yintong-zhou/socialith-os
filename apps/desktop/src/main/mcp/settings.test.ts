import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ clipboard: {}, dialog: {} }))
const { clearClipboardLater } = await import('./settings')

function fakeClipboard(text: string) {
  const board = { text, readText: async () => board.text, clear: vi.fn(() => { board.text = '' }) }
  return board
}

describe('clearClipboardLater', () => {
  afterEach(() => vi.useRealTimers())

  it('clears the token after 60 seconds', async () => {
    vi.useFakeTimers()
    const board = fakeClipboard('token')
    clearClipboardLater(board, 'token')
    await vi.advanceTimersByTimeAsync(59_999)
    expect(board.clear).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(board.text).toBe('')
  })

  it('keeps whatever the user copied afterwards', async () => {
    vi.useFakeTimers()
    const board = fakeClipboard('token')
    clearClipboardLater(board, 'token')
    board.text = 'something else'
    await vi.advanceTimersByTimeAsync(60_000)
    expect(board.clear).not.toHaveBeenCalled()
    expect(board.text).toBe('something else')
  })
})
