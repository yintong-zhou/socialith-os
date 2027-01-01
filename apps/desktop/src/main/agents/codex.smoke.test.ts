import { randomBytes } from 'node:crypto'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { eq } from 'drizzle-orm'
import { expect, it, vi } from 'vitest'
import { ensureWorkspace } from '../services/drafts'
import { agentAuditEvents } from '../storage/schema'
import { openStore, type Store } from '../storage/store'
import { runWorkspaceCodexTurn } from './codex'

const executable = process.env['SOCIALITH_TEST_CODEX_BIN']
// Signed-in dedicated Codex home. Setting it runs one model turn and consumes plan usage.
const liveHome = process.env['SOCIALITH_TEST_CODEX_LIVE_HOME']

async function withSyntheticStore(check: (store: Store, root: string) => Promise<void>): Promise<void> {
  const temp = realpathSync(tmpdir())
  const root = mkdtempSync(join(temp, 'socialith-codex-smoke-'))
  const migrations = fileURLToPath(new URL('../../../drizzle', import.meta.url))
  const store = openStore(join(root, 'data'), migrations)
  try {
    await check(store, root)
  } finally {
    store.close()
    const resolved = realpathSync(root)
    if (resolved === root && dirname(resolved) === temp) rmSync(resolved, { recursive: true, force: true })
  }
}

it.skipIf(!executable).each(['chat', 'research', 'image'])('validates the installed CLI in %s mode before sign-in', async (mode) => {
  await withSyntheticStore(async (store, root) => {
    const workspace = ensureWorkspace(store, 'Synthetic workspace')
    const onText = vi.fn()
    const status = await runWorkspaceCodexTurn(
      store,
      { executable: executable!, codexHome: join(root, 'codex') },
      { workspaceId: workspace.id, mcpTools: mode === 'chat' ? ['get_workspace'] : [], timeoutMs: 10_000 },
      { onText, structured: mode === 'research' ? { outputSchema: {}, webSearch: true, onSearch: vi.fn(), onAnswer: vi.fn() } : undefined, image: mode === 'image' ? { onImage: vi.fn() } : undefined }
    )

    expect(status).toBe('authentication_required')
    expect(onText).not.toHaveBeenCalled()
  })
}, 15_000)

it.skipIf(!executable || !liveHome)('reads a synthetic workspace through a model-driven MCP call', async () => {
  await withSyntheticStore(async (store) => {
    const name = 'Synthetic ' + randomBytes(6).toString('hex')
    const workspace = ensureWorkspace(store, name)
    let text = ''
    const status = await runWorkspaceCodexTurn(
      store,
      { executable: executable!, codexHome: liveHome! },
      {
        workspaceId: workspace.id,
        prompt: 'Call the socialith get_workspace tool, then reply with the workspace name only.',
        mcpTools: ['get_workspace'],
        timeoutMs: 120_000
      },
      { onText: (delta) => { text += delta } }
    )
    const events = store.db.select().from(agentAuditEvents).where(eq(agentAuditEvents.workspaceId, workspace.id)).all()
    const grant = events.find(({ operation }) => operation === 'grant_client')

    expect(status).toBe('completed')
    expect(text).toContain(name)
    // Model text alone cannot prove a tool call. The audit row can.
    expect(events).toContainEqual(expect.objectContaining({
      actorType: 'agent', actorId: grant?.targetId, operation: 'get_workspace', outcome: 'succeeded'
    }))
  })
}, 150_000)
