import { randomUUID } from 'node:crypto'
import { dialog, type BrowserWindow, type WebContents } from 'electron'
import { z } from 'zod'
import { perMillion, type OpenRouterModel, type OpenRouterStatus, type ProviderChoice } from '../shared/ai-provider'
import { IPC } from '../shared/ipc'
import {
  nicheBriefInput, nicheDecisionInput, nicheSuggestionRequest, type NicheSuggestionRequest, type NicheSuggestionResult
} from '../shared/niche'
import { listOpenRouterModels, MAX_OUTPUT_TOKENS, openRouterRunner } from './agents/openrouter'
import type { SecretStore } from './agents/secret-store'
import type { createAgentSessions } from './agents/sessions'
import type { StructuredRunner } from './agents/structured-runner'
import { onPageLost } from './agent-ipc'
import { createHandler, type IpcHandlers } from './ipc'
import { getWorkspace } from './services/drafts'
import { codexRunner, compareNiches, getNicheBrief, saveNicheBrief, setNicheDecision, suggestNicheBrief } from './services/niche-validation'
import type { Store } from './storage/store'

type Sessions = Pick<ReturnType<typeof createAgentSessions>, 'start' | 'cancel'>
type Locale = 'en' | 'it'

const consent = {
  en: {
    title: 'Paid OpenRouter request',
    message: (workspace: string, calls: number) =>
      `Send up to ${calls} request${calls === 1 ? '' : 's'} to OpenRouter for ${workspace}? Your OpenRouter account is charged.`,
    price: (input: string, output: string) => `input ${input}, output ${output} USD per 1M tokens`,
    cap: (tokens: number) => 'Each request returns at most ' + tokens.toLocaleString('en') + ' output tokens. The provider reports the actual cost afterwards.',
    allow: 'Send',
    cancel: 'Cancel'
  },
  it: {
    title: 'Richiesta a pagamento OpenRouter',
    message: (workspace: string, calls: number) =>
      `Inviare fino a ${calls} ${calls === 1 ? 'richiesta' : 'richieste'} a OpenRouter per ${workspace}? Il costo è addebitato sul tuo account OpenRouter.`,
    price: (input: string, output: string) => `input ${input}, output ${output} USD per 1M token`,
    cap: (tokens: number) => 'Ogni richiesta restituisce al massimo ' + tokens.toLocaleString('it') + ' token di output. Il costo effettivo è riportato dal provider al termine.',
    allow: 'Invia',
    cancel: 'Annulla'
  }
}

export { perMillion }

/** How many paid OpenRouter calls a suggestion can make: one per OpenRouter author, plus the critic once per author brief. */
export function paidCalls(request: { authors: ProviderChoice[]; critic: ProviderChoice | null }): number {
  const authors = request.authors.filter(({ provider }) => provider === 'openrouter').length
  return authors + (request.critic?.provider === 'openrouter' ? request.authors.length : 0)
}

/**
 * Strategy page (YIN-51) and OpenRouter (YIN-60, ADR 0006). The key crosses IPC once, renderer to main, and is never
 * returned. Every suggestion that would call OpenRouter is confirmed in a native dialog in main first.
 */
export function registerStrategy(
  ipc: IpcHandlers, origins: readonly string[], store: Store, window: () => BrowserWindow | null, sessions: Sessions, secrets: SecretStore
): void {
  const id = z.uuid()
  const locale = z.enum(['en', 'it'])
  const runs = new Map<string, { controller: AbortController; codexTurn?: string }>()

  async function status(): Promise<OpenRouterStatus> {
    return { configured: await secrets.isConfigured(), encryptionAvailable: secrets.isEncryptionAvailable() }
  }

  /**
   * Fails closed: every OpenRouter model must be in the freshly fetched, priced list, so the dialog never says
   * "price unavailable" and a compromised renderer cannot pick an unlisted or variable-price router.
   */
  async function confirmPaid(
    workspaceId: string, request: { authors: ProviderChoice[]; critic: ProviderChoice | null }, language: Locale
  ): Promise<'allowed' | 'declined' | 'configuration_rejected' | 'model_unavailable' | 'not_configured'> {
    const calls = paidCalls(request)
    if (calls === 0) return 'allowed'
    // No consent for a charge that cannot happen.
    if (!(await secrets.isConfigured())) return 'not_configured'
    const owner = window()
    if (!owner) return 'declined'
    const labels = consent[language]
    const listed = await listOpenRouterModels()
    if (listed.status !== 'completed') return 'configuration_rejected'
    const known = new Map<string, OpenRouterModel>(listed.models.map((model) => [model.id, model]))
    const models = [...new Set([...request.authors, ...(request.critic ? [request.critic] : [])]
      .filter(({ provider }) => provider === 'openrouter').map(({ model }) => model))]
    const lines: string[] = []
    for (const model of models) {
      const row = known.get(model)
      const input = perMillion(row?.promptPrice ?? null)
      const output = perMillion(row?.completionPrice ?? null)
      if (!input || !output) return 'model_unavailable'
      lines.push(`${model}: ${labels.price(input, output)}`)
    }
    const result = await dialog.showMessageBox(owner, {
      type: 'question', title: labels.title, message: labels.message(getWorkspace(store, workspaceId).name, calls),
      detail: [...lines, labels.cap(MAX_OUTPUT_TOKENS)].join('\n'), buttons: [labels.cancel, labels.allow], defaultId: 0, cancelId: 0, noLink: true
    })
    return result.response === 1 ? 'allowed' : 'declined'
  }

  async function suggest(
    sender: WebContents, requestId: string, workspaceId: string, request: NicheSuggestionRequest, language: Locale
  ): Promise<NicheSuggestionResult> {
    getWorkspace(store, workspaceId)
    if (runs.has(requestId)) throw new Error('Duplicate request')
    // Reserved before the dialog, so a duplicate id is refused and a cancel during the dialog is honored.
    const run: { controller: AbortController; codexTurn?: string } = { controller: new AbortController() }
    runs.set(requestId, run)
    const cancel = () => { run.controller.abort(); if (run.codexTurn) sessions.cancel(run.codexTurn) }
    // A reload or a renderer crash keeps the WebContents: watch those too, so paid calls never run orphaned.
    const unwatch = onPageLost(sender, cancel)
    try {
      const consented = await confirmPaid(workspaceId, request, language)
      if (consented !== 'allowed' || run.controller.signal.aborted) {
        const status = run.controller.signal.aborted ? 'cancelled' : consented as Exclude<typeof consented, 'allowed'>
        return { authors: request.authors.map((choice) => ({ choice, status, costUsd: null })) }
      }
      const runners = (choice: ProviderChoice): StructuredRunner => async (prompt, schema) => {
        if (run.controller.signal.aborted) return { status: 'cancelled', answer: '', costUsd: null }
        if (choice.provider === 'openrouter') {
          // Decrypted right before each request (ADR 0006): clearing the key stops the remaining calls.
          const key = await secrets.read()
          return openRouterRunner({ key, model: choice.model, signal: run.controller.signal })(prompt, schema)
        }
        // A new turn id per Codex run: the session slot matches only the running turn.
        const turn = randomUUID()
        run.codexTurn = turn
        return codexRunner(sessions, turn, workspaceId, language, choice)(prompt, schema)
      }
      return await suggestNicheBrief({ store, workspaceId, request, locale: language, runners })
    } finally {
      runs.delete(requestId)
      unwatch()
    }
  }

  ipc.handle(IPC.getNicheBrief, createHandler(origins, z.tuple([id]), (workspaceId) => getNicheBrief(store, workspaceId)))
  ipc.handle(IPC.saveNicheBrief, createHandler(origins, z.tuple([id, nicheBriefInput]), (workspaceId, input) =>
    saveNicheBrief(store, workspaceId, input)))
  ipc.handle(IPC.setNicheDecision, createHandler(origins, z.tuple([id, nicheDecisionInput]), (workspaceId, { decision, note }) =>
    setNicheDecision(store, workspaceId, decision, note)))
  ipc.handle(IPC.compareNiches, createHandler(origins, z.tuple([id, id]), (a, b) => compareNiches(store, a, b)))
  ipc.handle(IPC.suggestNicheBrief, (event, ...input) => createHandler(origins, z.tuple([id, id, nicheSuggestionRequest, locale]),
    (requestId, workspaceId, request, language) => suggest(event.sender, requestId, workspaceId, request, language))(event, ...input))
  ipc.handle(IPC.cancelNicheSuggestion, createHandler(origins, z.tuple([id]), (requestId) => {
    const run = runs.get(requestId)
    if (!run) return
    run.controller.abort()
    if (run.codexTurn) sessions.cancel(run.codexTurn)
  }))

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
