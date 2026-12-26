import type { BrowserWindow, WebContents } from 'electron'
import { z } from 'zod'
import { IPC } from '../shared/ipc'
import { logAdviceRequest, type LogAdviceRequest, type LogAdviceResult } from '../shared/log-advice'
import type { SecretStore } from './agents/secret-store'
import { createHandler, type IpcHandlers } from './ipc'
import { createProviderRuns, type Sessions } from './provider-runs'
import { logProviderOutcome, type AppLog } from './services/app-log'
import { adviceSchema, createAdvicePreviews, readAdvice } from './services/log-advice'
import { statusOutcome, type RunTracker } from './services/run-tracker'

type Locale = 'en' | 'it'
const subjects = { en: 'log troubleshooting', it: 'la diagnosi dei log' }

/** Log viewer and AI advice (YIN-66). Entries hold event codes only, and the file path stays in main. */
export function registerLogs(
  ipc: IpcHandlers, origins: readonly string[], log: Pick<AppLog, 'read' | 'find'>, window: () => BrowserWindow | null,
  sessions: Sessions, secrets: SecretStore, tracker: RunTracker
): void {
  const runs = createProviderRuns({ window, sessions, secrets, runs: tracker })
  const preview = createAdvicePreviews(log)

  /** Sends only the text the token was issued for, to the same provider and model. With a stale token it sends nothing. */
  async function advise(
    sender: WebContents, requestId: string, workspaceId: string | null, request: LogAdviceRequest, token: string, locale: Locale
  ): Promise<LogAdviceResult> {
    const { choice } = request
    const current = preview(request, locale)
    if (current.status !== 'ready') return current
    if (current.preview.token !== token) return { status: 'preview_changed', preview: current.preview }
    if (choice.provider !== 'openrouter' && !workspaceId) return { status: 'workspace_missing' }
    return runs.start<LogAdviceResult>(sender, requestId, {
      kind: 'logAdvice', choices: [choice], paidCalls: 1, subject: () => subjects[locale], workspaceId, locale
    }, (status) => ({ status, costUsd: null }), async (runners) => {
      const { status, answer, costUsd } = await runners(choice)(current.preview.text, adviceSchema)
      if (status !== 'completed') return { status, costUsd }
      const advice = readAdvice(answer)
      if (advice) return { status, advice, costUsd }
      logProviderOutcome(choice.provider, 'invalid_result')
      return { status: 'invalid_result', costUsd }
    }, ({ status }) => statusOutcome(status))
  }

  const locale = z.enum(['en', 'it'])
  ipc.handle(IPC.readLogs, createHandler(origins, z.tuple([]), () => log.read()))
  ipc.handle(IPC.previewLogAdvice, createHandler(origins, z.tuple([logAdviceRequest, locale]), preview))
  ipc.handle(IPC.requestLogAdvice, (event, ...input) => createHandler(origins,
    z.tuple([z.uuid(), z.uuid().nullable(), logAdviceRequest, z.string().max(64), locale]),
    (requestId, workspaceId, request, token, language) => advise(event.sender, requestId, workspaceId, request, token, language))(event, ...input))
  ipc.handle(IPC.cancelLogAdvice, createHandler(origins, z.tuple([z.uuid()]), runs.cancel))
}
