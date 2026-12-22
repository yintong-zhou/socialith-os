import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ dialog: {} }))
const { claudeInputArgs, claudeResizeArgs, claudeSignInCommand, claudeStartArgs, onPageLost, signInArgs, signInCommand, turnArgs } = await import('./agent-ipc')
const { EventEmitter } = await import('node:events')

describe('onPageLost', () => {
  const page = () => Object.assign(new EventEmitter(), { isDestroyed: () => false })
  const navigation = (isMainFrame: boolean, isSameDocument: boolean) => ({ isMainFrame, isSameDocument })

  it.each([
    ['a reload', (p: InstanceType<typeof EventEmitter>) => p.emit('did-start-navigation', navigation(true, false))],
    ['a renderer crash', (p: InstanceType<typeof EventEmitter>) => p.emit('render-process-gone')],
    ['closing the page', (p: InstanceType<typeof EventEmitter>) => p.emit('destroyed')]
  ])('ends the session on %s', (_name, happen) => {
    const sender = page()
    const lost = vi.fn()
    onPageLost(sender as never, lost)
    happen(sender)
    expect(lost).toHaveBeenCalledOnce()
  })

  it('ignores in-page and subframe navigation, and stops after unsubscribing', () => {
    const sender = page()
    const lost = vi.fn()
    const unwatch = onPageLost(sender as never, lost)
    sender.emit('did-start-navigation', navigation(true, true))
    sender.emit('did-start-navigation', navigation(false, false))
    unwatch()
    sender.emit('did-start-navigation', navigation(true, false))
    sender.emit('destroyed')
    expect(lost).not.toHaveBeenCalled()
    expect(sender.eventNames()).toEqual([])
  })
})

describe('signInArgs', () => {
  it('accepts only a known agent, never a path or a command', () => {
    expect(signInArgs.safeParse(['codex']).success).toBe(true)
    expect(signInArgs.safeParse(['claude']).success).toBe(true)
    expect(signInArgs.safeParse(['C:\\evil.exe']).success).toBe(false)
    expect(signInArgs.safeParse(['claude', 'auth login --console']).success).toBe(false)
  })
})

describe('claudeSignInCommand', () => {
  it('signs in the dedicated profile with the Claude subscription', () => {
    expect(claudeSignInCommand("C:\\O'Brien\\claude.exe", 'C:\\Users\\me\\AppData\\Roaming\\SocialithOS\\claude-home')).toBe(
      "$env:CLAUDE_CONFIG_DIR = 'C:\\Users\\me\\AppData\\Roaming\\SocialithOS\\claude-home'; & 'C:\\O''Brien\\claude.exe' auth login --claudeai"
    )
  })
})

describe('Claude session arguments', () => {
  const id = crypto.randomUUID()
  const valid = { workspaceId: crypto.randomUUID(), tools: ['get_workspace'], resume: false, dark: true, cols: 100, rows: 30, locale: 'it' }

  it('accepts a session request, keystrokes and a resize', () => {
    expect(claudeStartArgs.safeParse([id, valid]).success).toBe(true)
    expect(claudeInputArgs.safeParse([id, '\r']).success).toBe(true)
    expect(claudeResizeArgs.safeParse([id, 80, 24]).success).toBe(true)
  })

  it.each([
    ['a prompt', [id, { ...valid, prompt: 'Write a caption' }]],
    ['an executable', [id, { ...valid, executable: 'C:\\evil.exe' }]],
    ['extra arguments', [id, { ...valid, args: ['--dangerously-skip-permissions'] }]],
    ['an unknown tool', [id, { ...valid, tools: ['publish_post'] }]],
    ['a missing resume flag', [id, { ...valid, resume: undefined }]],
    ['an oversized terminal', [id, { ...valid, cols: 5000 }]],
    ['a fractional size', [id, { ...valid, rows: 10.5 }]],
    ['a non-UUID session', ['session-1', valid]]
  ])('rejects a start with %s', (_name, args) => {
    expect(claudeStartArgs.safeParse(args).success).toBe(false)
  })

  it('rejects empty or oversized input and bad sizes', () => {
    expect(claudeInputArgs.safeParse([id, '']).success).toBe(false)
    expect(claudeInputArgs.safeParse([id, 'x'.repeat(65_537)]).success).toBe(false)
    expect(claudeResizeArgs.safeParse([id, 0, 24]).success).toBe(false)
  })
})

describe('signInCommand', () => {
  it('signs in the dedicated profile with keyring storage', () => {
    expect(signInCommand('C:\\Codex\\codex.exe', 'C:\\Users\\me\\AppData\\Roaming\\SocialithOS\\codex-home')).toBe(
      "$env:CODEX_HOME = 'C:\\Users\\me\\AppData\\Roaming\\SocialithOS\\codex-home'; & 'C:\\Codex\\codex.exe' -c cli_auth_credentials_store=keyring login"
    )
  })

  it('keeps quotes in paths literal', () => {
    expect(signInCommand("C:\\O'Brien\\codex.exe", 'C:\\home')).toContain("& 'C:\\O''Brien\\codex.exe'")
  })

  it.each(['\u2018', '\u2019', '\u201a', '\u201b'])('keeps the typographic quote %s in both paths', (mark) => {
    const command = signInCommand('C:\\O' + mark + 'Brien\\codex.exe', 'C:\\O' + mark + 'Brien\\home')
    const folder = 'C:\\O' + mark + mark + 'Brien'
    expect(command).toContain("$env:CODEX_HOME = '" + folder + "\\home'")
    expect(command).toContain("& '" + folder + "\\codex.exe'")
  })
})

describe('turnArgs', () => {
  const id = crypto.randomUUID()
  const valid = { workspaceId: crypto.randomUUID(), prompt: 'Hi', tools: ['get_workspace'], locale: 'en' }

  it('accepts a prompt with tools and a sign-in check without one', () => {
    expect(turnArgs.safeParse([id, valid]).success).toBe(true)
    expect(turnArgs.safeParse([id, { ...valid, prompt: undefined, tools: [] }]).success).toBe(true)
  })

  it.each([
    ['a non-UUID turn ID', ['turn-1', valid]],
    ['a non-UUID workspace', [id, { ...valid, workspaceId: 'default' }]],
    ['a blank prompt', [id, { ...valid, prompt: '   ' }]],
    ['an oversized prompt', [id, { ...valid, prompt: 'x'.repeat(16_385) }]],
    ['an unknown tool', [id, { ...valid, tools: ['publish_post'] }]],
    ['a repeated tool', [id, { ...valid, tools: ['get_workspace', 'get_workspace'] }]],
    ['an unknown locale', [id, { ...valid, locale: 'fr' }]],
    ['an extra field', [id, { ...valid, executable: 'C:\\evil.exe' }]],
    ['an extra argument', [id, valid, 'more']]
  ])('rejects %s', (_name, args) => {
    expect(turnArgs.safeParse(args).success).toBe(false)
  })
})
