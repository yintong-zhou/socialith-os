// YIN-46: desktop entry point for Codex turns. The Codex process is mocked; codex-protocol.test.ts covers it.
import { describe, expect, it, vi } from 'vitest'
import type { AgentTurnRequest, CodexTurnStatus } from '../../shared/agent'
import { createAgentSessions, type CodexSettings } from './sessions'

const codex: CodexSettings = { executable: 'C:\\codex.exe', codexHome: 'C:\\data\\codex-home' }
const request: AgentTurnRequest = { workspaceId: crypto.randomUUID(), prompt: 'Draft a caption', tools: [], locale: 'en' }

function setup(overrides: Partial<Parameters<typeof createAgentSessions<CodexSettings>>[0]> = {}) {
  const runTurn = vi.fn<Parameters<typeof createAgentSessions<CodexSettings>>[0]['runTurn']>(async (_settings, _input, { onText }) => {
    onText('Hello')
    onText(' there')
    return 'completed'
  })
  const confirmTools = vi.fn(async () => true)
  const sessions = createAgentSessions({ settings: async () => codex, confirmTools, runTurn, ...overrides })
  return { sessions, runTurn, confirmTools: overrides.confirmTools ?? confirmTools }
}

describe('createAgentSessions', () => {
  it('streams text and returns the Codex status', async () => {
    const { sessions, runTurn } = setup()
    const onText = vi.fn()
    await expect(sessions.start('turn-1', request, onText)).resolves.toBe('completed')
    expect(onText.mock.calls).toEqual([['Hello'], [' there']])
    expect(runTurn).toHaveBeenCalledWith(codex, { workspaceId: request.workspaceId, prompt: 'Draft a caption', mcpTools: [] },
      expect.objectContaining({ signal: expect.any(AbortSignal) }))
  })

  it('stops before Codex when no executable is chosen', async () => {
    const { sessions, runTurn } = setup({ settings: async () => null })
    await expect(sessions.start('turn-1', request, vi.fn())).resolves.toBe('not_configured')
    expect(runTurn).not.toHaveBeenCalled()
  })

  it('asks for native confirmation before granting tools, and sends nothing when declined', async () => {
    const { sessions, runTurn, confirmTools } = setup({ confirmTools: vi.fn(async () => false) })
    const withTools = { ...request, tools: ['get_workspace', 'create_draft'] } satisfies AgentTurnRequest
    await expect(sessions.start('turn-1', withTools, vi.fn())).resolves.toBe('declined')
    expect(confirmTools).toHaveBeenCalledWith(withTools)
    expect(runTurn).not.toHaveBeenCalled()
  })

  it('runs a turn without a workspace, but never with tools', async () => {
    const { sessions, runTurn, confirmTools } = setup()
    const local = { prompt: 'Research a name', tools: [], locale: 'en' as const }
    await expect(sessions.start('turn-1', { ...local, tools: ['get_workspace'] }, vi.fn())).resolves.toBe('configuration_rejected')
    expect(confirmTools).not.toHaveBeenCalled()
    expect(runTurn).not.toHaveBeenCalled()
    await expect(sessions.start('turn-2', local, vi.fn())).resolves.toBe('completed')
    expect(runTurn.mock.calls[0]![1].workspaceId).toBeUndefined()
  })

  it('passes confirmed tools to the turn', async () => {
    const { sessions, runTurn } = setup()
    await sessions.start('turn-1', { ...request, tools: ['create_draft'] }, vi.fn())
    expect(runTurn.mock.calls[0]![1].mcpTools).toEqual(['create_draft'])
  })

  it('takes images from main only, never from the request', async () => {
    const { sessions, runTurn } = setup()
    const images = [{ mime: 'image/jpeg' as const, base64: 'AAAA' }]
    await sessions.start('turn-1', request, vi.fn(), { images: async () => images })
    expect(runTurn.mock.calls[0]![1].images).toEqual(images)
    await sessions.start('turn-2', { ...request, images } as AgentTurnRequest, vi.fn())
    expect(runTurn.mock.calls[1]![1]).toEqual({ workspaceId: request.workspaceId, prompt: 'Draft a caption', mcpTools: [] })
  })

  it('never grants tools to a sign-in check', async () => {
    const { sessions, runTurn, confirmTools } = setup()
    await sessions.start('turn-1', { ...request, prompt: undefined, tools: ['create_draft'] }, vi.fn())
    expect(confirmTools).not.toHaveBeenCalled()
    expect(runTurn.mock.calls[0]![1]).toEqual({ workspaceId: request.workspaceId, prompt: undefined, mcpTools: [] })
  })

  it('runs one turn at a time and cancels only the named turn', async () => {
    let finish: (status: CodexTurnStatus) => void = () => {}
    const runTurn = vi.fn((_settings: CodexSettings, _input: unknown, { signal }: { signal: AbortSignal }) =>
      new Promise<CodexTurnStatus>((resolve) => {
        finish = resolve
        signal.addEventListener('abort', () => resolve('cancelled'))
      }))
    const { sessions } = setup({ runTurn })
    const first = sessions.start('turn-1', request, vi.fn())
    await vi.waitFor(() => expect(runTurn).toHaveBeenCalled())

    const onStep = vi.fn()
    await expect(sessions.start('turn-2', request, vi.fn(), { onStep })).resolves.toBe('busy')
    expect(onStep).not.toHaveBeenCalled()
    sessions.cancel('turn-2')
    sessions.cancel('turn-1')
    await expect(first).resolves.toBe('cancelled')

    // The slot is free again once the turn ends.
    const second = sessions.start('turn-3', request, vi.fn())
    await vi.waitFor(() => expect(runTurn).toHaveBeenCalledTimes(2))
    finish('completed')
    await expect(second).resolves.toBe('completed')
  })

  it('reports the slot, image reading and the turn steps in order', async () => {
    const onStep = vi.fn()
    const { sessions } = setup({ runTurn: async (_settings, _input, observer) => {
      observer.onStep?.('thinking')
      return 'completed'
    } })
    await sessions.start('turn-1', request, vi.fn(), { onStep, images: async () => {
      expect(onStep.mock.lastCall).toEqual(['readingImages'])
      return []
    } })
    expect(onStep.mock.calls).toEqual([['starting'], ['readingImages'], ['starting'], ['thinking']])
    onStep.mockClear()
    await sessions.start('turn-2', request, vi.fn(), { onStep })
    expect(onStep.mock.calls).toEqual([['starting'], ['thinking']])
  })

  it('asks for no tool confirmation after cancellation while settings load', async () => {
    let loaded: (value: CodexSettings) => void = () => {}
    const saved = new Promise<CodexSettings>((resolve) => { loaded = resolve })
    const { sessions, runTurn, confirmTools } = setup({ settings: () => saved })
    const result = sessions.start('turn-1', { ...request, tools: ['get_workspace'] }, vi.fn())
    sessions.cancel('turn-1')
    loaded(codex)
    expect(await result).toBe('cancelled')
    expect(confirmTools).not.toHaveBeenCalled()
    expect(runTurn).not.toHaveBeenCalled()
  })

  it('does not start Codex when cancelled during the tool confirmation', async () => {
    let answer: (allowed: boolean) => void = () => {}
    const confirmTools = vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve }))
    const { sessions, runTurn } = setup({ confirmTools })
    const turn = sessions.start('turn-1', { ...request, tools: ['get_workspace'] }, vi.fn())
    await vi.waitFor(() => expect(confirmTools).toHaveBeenCalled())
    sessions.cancel('turn-1')
    answer(true)
    await expect(turn).resolves.toBe('cancelled')
    expect(runTurn).not.toHaveBeenCalled()
  })

  it('sends nothing when cancelled while the images are read, and frees the slot when they cannot be', async () => {
    const { sessions, runTurn } = setup()
    let loaded: (images: []) => void = () => {}
    const images = vi.fn(() => new Promise<[]>((resolve) => { loaded = resolve }))
    const turn = sessions.start('turn-1', request, vi.fn(), { images })
    await vi.waitFor(() => expect(images).toHaveBeenCalled())
    const second = vi.fn(async () => [])
    await expect(sessions.start('turn-2', request, vi.fn(), { images: second })).resolves.toBe('busy')
    expect(second).not.toHaveBeenCalled()
    sessions.cancel('turn-1')
    loaded([])
    await expect(turn).resolves.toBe('cancelled')
    await expect(sessions.start('turn-3', request, vi.fn(), { images: async () => { throw new Error('unreadable') } })).rejects.toThrow('unreadable')
    expect(runTurn).not.toHaveBeenCalled()
    await expect(sessions.start('turn-4', request, vi.fn())).resolves.toBe('completed')
  })

  it('frees the slot when Codex throws', async () => {
    const { sessions } = setup({ runTurn: vi.fn(async () => { throw new Error('workspace missing') }) })
    await expect(sessions.start('turn-1', request, vi.fn())).rejects.toThrow('workspace missing')
    await expect(sessions.start('turn-2', request, vi.fn())).rejects.toThrow('workspace missing')
  })
})
