import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ dialog: {} }))
const { signInCommand, turnArgs } = await import('./agent-ipc')

describe('signInCommand', () => {
  it('signs in the dedicated profile with keyring storage', () => {
    expect(signInCommand('C:\\Codex\\codex.exe', 'C:\\Users\\me\\AppData\\Roaming\\SocialithOS\\codex-home')).toBe(
      "$env:CODEX_HOME = 'C:\\Users\\me\\AppData\\Roaming\\SocialithOS\\codex-home'; & 'C:\\Codex\\codex.exe' -c cli_auth_credentials_store=keyring login"
    )
  })

  it('keeps quotes in paths literal', () => {
    expect(signInCommand("C:\\O'Brien\\codex.exe", 'C:\\home')).toContain("& 'C:\\O''Brien\\codex.exe'")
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
