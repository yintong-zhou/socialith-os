import { describe, expect, it } from 'vitest'
import { parseCodexLogin } from './codex'

describe('parseCodexLogin', () => {
  it('accepts only a ChatGPT login', () => {
    expect(parseCodexLogin('Logged in using ChatGPT\n')).toEqual({ status: 'ready', plan: 'chatgpt' })
  })

  it.each(['Not logged in\n', 'Logged in using an API key - sk-proj-***\n'])('asks to sign in for %j', (output) => {
    expect(parseCodexLogin(output)).toEqual({ status: 'authentication_required', plan: null })
  })

  it('reports unexpected output, such as a missing CODEX_HOME, as unavailable', () => {
    expect(parseCodexLogin('Error loading configuration: CODEX_HOME points to "x", but that path does not exist'))
      .toEqual({ status: 'unavailable', plan: null })
  })
})
