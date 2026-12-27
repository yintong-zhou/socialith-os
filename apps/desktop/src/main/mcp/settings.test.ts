import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { archiveDraft, createDraft, ensureWorkspace, reviseDraft } from '../services/drafts'
import { openStore } from '../storage/store'
import { auditAgent } from './access'

vi.mock('electron', () => ({ clipboard: {}, dialog: {} }))
const { clearClipboardLater, createMcpSettings } = await import('./settings')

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

it('names the draft of each write in the activity list, and nothing else', ({ onTestFinished }) => {
  const directory = mkdtempSync(join(tmpdir(), 'socialith-mcp-settings-'))
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }))
  const store = openStore(directory, join(import.meta.dirname, '../../../drizzle'))
  onTestFinished(() => store.close())
  const { id: workspaceId } = ensureWorkspace(store, 'Studio')
  const other = ensureWorkspace(store, 'Other')
  const kept = createDraft(store, workspaceId, { caption: 'Before' })
  reviseDraft(store, workspaceId, { draftId: kept.id, caption: 'Current caption' })
  const archived = createDraft(store, workspaceId, { caption: 'Archived caption' })
  archiveDraft(store, workspaceId, archived.id)
  const foreign = createDraft(store, other.id, { caption: 'Foreign caption' })

  const settings = createMcpSettings(store)
  expect(settings.audit(workspaceId)).toEqual([])
  const events = [
    ['create_draft', 'succeeded', kept.id, 'Current caption'],
    ['update_draft', 'succeeded', kept.id, 'Current caption'],
    ['archive_draft', 'succeeded', archived.id, 'Archived caption'],
    ['update_niche_brief', 'succeeded', workspaceId, null],
    ['archive_draft', 'denied', undefined, null],
    ['archive_draft', 'succeeded', foreign.id, null]
  ] as const
  for (const [operation, outcome, targetId] of events) auditAgent(store.db, workspaceId, 'client', operation, outcome, targetId)

  const listed = settings.audit(workspaceId)
  expect(listed.map(({ operation, outcome, draftCaption }) => [operation, outcome, draftCaption]).sort())
    .toEqual(events.map(([operation, outcome, , caption]) => [operation, outcome, caption]).sort())
  expect(listed[0]).not.toHaveProperty('targetId')
})
