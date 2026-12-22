// The number of paid requests the operator confirmed is a limit (ADR 0006). Dialog and provider are mocked.
import { EventEmitter } from 'node:events'
import { expect, it, vi } from 'vitest'
import type { ProviderChoice } from '../shared/ai-provider'
import type { StructuredRunner } from './agents/structured-runner'

const run = vi.fn(async () => ({ status: 'completed', answer: '{}', costUsd: '0.001' }))
vi.mock('electron', () => ({ dialog: {} }))
vi.mock('./confirm', () => ({ confirmInApp: async () => true }))
vi.mock('./agents/openrouter', () => ({
  MAX_OUTPUT_TOKENS: 8192,
  listOpenRouterModels: async () => ({
    status: 'completed', models: [{ id: 'vendor/model', name: 'M', promptPrice: '0.000001', completionPrice: '0.000001', contextLength: 1 }]
  }),
  openRouterRunner: () => run
}))
const { createProviderRuns } = await import('./provider-runs')

it('refuses a paid request above the confirmed number before it reads the key, and does not count Codex', async () => {
  const read = vi.fn(async () => 'synthetic-key')
  const start = vi.fn(async () => 'completed')
  const router: ProviderChoice = { provider: 'openrouter', model: 'vendor/model' }
  const codex: ProviderChoice = { provider: 'codex', model: 'gpt-synthetic' }
  const request = (work: (runners: (choice: ProviderChoice) => StructuredRunner) => Promise<unknown>) =>
    createProviderRuns({
      window: () => ({}) as never, sessions: { start, cancel: () => {} } as never, secrets: { isConfigured: async () => true, read } as never
    }).start(Object.assign(new EventEmitter(), { isDestroyed: () => false }) as never, crypto.randomUUID(), {
      choices: [router, codex], paidCalls: 2, subject: () => 'a test', workspaceId: crypto.randomUUID(), locale: 'en'
    }, (status) => status, work)

  await request(async (runners) => {
    // Started together, as the authors of a panel are.
    const results = await Promise.allSettled([router, router, router, codex].map((choice) => runners(choice)('prompt', {})))
    expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled', 'rejected', 'fulfilled'])
  })
  expect([read, run, start].map((mock) => mock.mock.calls.length)).toEqual([2, 2, 1])
  // The count belongs to one confirmed run.
  await request(async (runners) => { await runners(router)('prompt', {}) })
  expect(run).toHaveBeenCalledTimes(3)
})
