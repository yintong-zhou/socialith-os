import type { BrowserWindow, WebContents } from 'electron'
import { z } from 'zod'
import { perMillion, type OpenRouterStatus, type ProviderChoice } from '../shared/ai-provider'
import { IPC } from '../shared/ipc'
import {
  nicheBriefInput, nicheDecisionInput, nicheSuggestionRequest, type NicheSuggestionRequest, type NicheSuggestionResult
} from '../shared/niche'
import { listOpenRouterModels } from './agents/openrouter'
import type { SecretStore } from './agents/secret-store'
import { createHandler, type IpcHandlers } from './ipc'
import { createProviderRuns, type Sessions } from './provider-runs'
import { getWorkspace } from './services/drafts'
import { compareNiches, getNicheBrief, saveNicheBrief, setNicheDecision, suggestNicheBrief } from './services/niche-validation'
import type { Store } from './storage/store'
import { statusOutcome, type RunTracker } from './services/run-tracker'

type Locale = 'en' | 'it'

export { perMillion }

/** How many paid OpenRouter calls a suggestion can make: one per OpenRouter author, plus the critic once per author brief. */
export function paidCalls(request: { authors: ProviderChoice[]; critic: ProviderChoice | null }): number {
  const authors = request.authors.filter(({ provider }) => provider === 'openrouter').length
  return authors + (request.critic?.provider === 'openrouter' ? request.authors.length : 0)
}

/**
 * Strategy page (YIN-51) and OpenRouter (YIN-60, ADR 0006). The key crosses IPC once, renderer to main, and is never
 * returned. Every suggestion that would call OpenRouter is confirmed in a window owned by main first.
 */
export function registerStrategy(
  ipc: IpcHandlers, origins: readonly string[], store: Store, window: () => BrowserWindow | null, sessions: Sessions, secrets: SecretStore,
  tracker: RunTracker
): void {
  const id = z.uuid()
  const locale = z.enum(['en', 'it'])
  const runs = createProviderRuns({ window, sessions, secrets, runs: tracker })

  async function status(): Promise<OpenRouterStatus> {
    return { configured: await secrets.isConfigured(), encryptionAvailable: secrets.isEncryptionAvailable() }
  }

  async function suggest(
    sender: WebContents, requestId: string, workspaceId: string, request: NicheSuggestionRequest, language: Locale
  ): Promise<NicheSuggestionResult> {
    getWorkspace(store, workspaceId)
    return runs.start<NicheSuggestionResult>(sender, requestId, {
      kind: 'nicheBrief', choices: [...request.authors, ...(request.critic ? [request.critic] : [])], paidCalls: paidCalls(request),
      subject: () => getWorkspace(store, workspaceId).name, workspaceId, locale: language
    }, (status) => ({ authors: request.authors.map((choice) => ({ choice, status, costUsd: null })) }),
    (runners) => suggestNicheBrief({ store, workspaceId, request, locale: language, runners }),
    ({ authors }) => statusOutcome(authors.some(({ status }) => status === 'completed') ? 'completed' : authors[0]?.status ?? 'failed'))
  }

  ipc.handle(IPC.getNicheBrief, createHandler(origins, z.tuple([id]), (workspaceId) => getNicheBrief(store, workspaceId)))
  ipc.handle(IPC.saveNicheBrief, createHandler(origins, z.tuple([id, nicheBriefInput]), (workspaceId, input) =>
    saveNicheBrief(store, workspaceId, input)))
  ipc.handle(IPC.setNicheDecision, createHandler(origins, z.tuple([id, nicheDecisionInput]), (workspaceId, { decision, note }) =>
    setNicheDecision(store, workspaceId, decision, note)))
  ipc.handle(IPC.compareNiches, createHandler(origins, z.tuple([id, id]), (a, b) => compareNiches(store, a, b)))
  ipc.handle(IPC.suggestNicheBrief, (event, ...input) => createHandler(origins, z.tuple([id, id, nicheSuggestionRequest, locale]),
    (requestId, workspaceId, request, language) => suggest(event.sender, requestId, workspaceId, request, language))(event, ...input))
  ipc.handle(IPC.cancelNicheSuggestion, createHandler(origins, z.tuple([id]), runs.cancel))

  ipc.handle(IPC.inspectOpenRouter, createHandler(origins, z.tuple([]), status))
  ipc.handle(IPC.setOpenRouterKey, createHandler(origins, z.tuple([z.string().max(1024)]), async (key) => {
    const saved = await secrets.save(key)
    return { saved, ...(await status()) }
  }))
  ipc.handle(IPC.clearOpenRouterKey, createHandler(origins, z.tuple([]), async () => {
    await secrets.clear()
    return status()
  }))
  ipc.handle(IPC.listOpenRouterModels, createHandler(origins, z.tuple([]), () => listOpenRouterModels()))
}
