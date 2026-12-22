import { randomUUID } from 'node:crypto'
import { dialog, type BrowserWindow, type WebContents } from 'electron'
import { perMillion, type OpenRouterModel, type ProviderChoice } from '../shared/ai-provider'
import { onPageLost } from './agent-ipc'
import { listOpenRouterModels, MAX_OUTPUT_TOKENS, openRouterRunner } from './agents/openrouter'
import type { SecretStore } from './agents/secret-store'
import type { createAgentSessions } from './agents/sessions'
import type { StructuredRunner } from './agents/structured-runner'
import { logProviderOutcome } from './services/app-log'
import { cliRunner } from './services/niche-validation'

export type Sessions = Pick<ReturnType<typeof createAgentSessions>, 'start' | 'cancel'>
type Locale = 'en' | 'it'

const consent = {
  en: {
    title: 'Paid OpenRouter request',
    message: (subject: string, calls: number) =>
      `Send up to ${calls} request${calls === 1 ? '' : 's'} to OpenRouter for ${subject}? Your OpenRouter account is charged.`,
    price: (input: string, output: string) => `input ${input}, output ${output} USD per 1M tokens`,
    cap: (tokens: number) => 'Each request returns at most ' + tokens.toLocaleString('en') + ' output tokens. The provider reports the actual cost afterwards.',
    allow: 'Send',
    cancel: 'Cancel'
  },
  it: {
    title: 'Richiesta a pagamento OpenRouter',
    message: (subject: string, calls: number) =>
      `Inviare fino a ${calls} ${calls === 1 ? 'richiesta' : 'richieste'} a OpenRouter per ${subject}? Il costo è addebitato sul tuo account OpenRouter.`,
    price: (input: string, output: string) => `input ${input}, output ${output} USD per 1M token`,
    cap: (tokens: number) => 'Ogni richiesta restituisce al massimo ' + tokens.toLocaleString('it') + ' token di output. Il costo effettivo è riportato dal provider al termine.',
    allow: 'Invia',
    cancel: 'Annulla'
  }
}

type Refusal = 'declined' | 'configuration_rejected' | 'model_unavailable' | 'not_configured'
type Run = { controller: AbortController; cliTurns: Set<string> }
type RunRequest = {
  /** Every model the run can use. */
  choices: ProviderChoice[]
  /** The most OpenRouter requests it can make. The dialog states it and the runner enforces it. */
  paidCalls: number
  /** What the dialog says the requests are for. */
  subject: () => string
  /** The CLIs need one to open their session; no workspace data is added to the prompt. */
  workspaceId: string
  locale: Locale
}

/**
 * The only way a feature with a provider choice reaches a model (ADR 0006). Runners exist only after the paid gate, so no
 * caller can skip it. A run is cancelled by its request id or when its page goes away.
 */
export function createProviderRuns({ window, sessions, secrets }: {
  window: () => BrowserWindow | null; sessions: Sessions; secrets: SecretStore
}) {
  const runs = new Map<string, Run>()

  /**
   * Fails closed: every OpenRouter model must be in the freshly fetched, priced list, so the dialog never says
   * "price unavailable" and a compromised renderer cannot pick an unlisted or variable-price router.
   */
  async function confirmPaid({ choices, paidCalls, subject, locale }: RunRequest): Promise<'allowed' | Refusal> {
    const models = [...new Set(choices.filter(({ provider }) => provider === 'openrouter').map(({ model }) => model))]
    if (models.length === 0) return 'allowed'
    // No consent for a charge that cannot happen.
    if (!(await secrets.isConfigured())) return 'not_configured'
    const owner = window()
    if (!owner) return 'declined'
    const labels = consent[locale]
    const listed = await listOpenRouterModels()
    if (listed.status !== 'completed') return 'configuration_rejected'
    const known = new Map<string, OpenRouterModel>(listed.models.map((model) => [model.id, model]))
    const lines: string[] = []
    for (const model of models) {
      const row = known.get(model)
      const input = perMillion(row?.promptPrice ?? null)
      const output = perMillion(row?.completionPrice ?? null)
      if (!input || !output) return 'model_unavailable'
      lines.push(`${model}: ${labels.price(input, output)}`)
    }
    const result = await dialog.showMessageBox(owner, {
      type: 'question', title: labels.title, message: labels.message(subject(), paidCalls),
      detail: [...lines, labels.cap(MAX_OUTPUT_TOKENS)].join('\n'), buttons: [labels.cancel, labels.allow], defaultId: 0, cancelId: 0, noLink: true
    })
    return result.response === 1 ? 'allowed' : 'declined'
  }

  function abort(run: Run): void {
    run.controller.abort()
    for (const turn of run.cliTurns) sessions.cancel(turn)
  }

  return {
    cancel(requestId: string): void {
      const run = runs.get(requestId)
      if (run) abort(run)
    },
    async start<T>(
      sender: WebContents, requestId: string, request: RunRequest,
      refused: (status: Refusal | 'cancelled') => T, work: (runners: (choice: ProviderChoice) => StructuredRunner) => Promise<T>
    ): Promise<T> {
      if (runs.has(requestId)) throw new Error('Duplicate request')
      // Reserved before the dialog, so a duplicate id is refused and a cancel during the dialog is honored.
      const run: Run = { controller: new AbortController(), cliTurns: new Set() }
      runs.set(requestId, run)
      const { signal } = run.controller
      // A reload or a renderer crash keeps the WebContents: watch those too, so paid calls never run orphaned.
      const unwatch = onPageLost(sender, () => abort(run))
      try {
        const consented = await confirmPaid(request)
        if (signal.aborted) return refused('cancelled')
        if (consented !== 'allowed') {
          // A list that could not be fetched is already in the log.
          if (consented !== 'configuration_rejected') logProviderOutcome('openrouter', consented)
          return refused(consented)
        }
        let paid = 0
        return await work((choice) => async (prompt, schema) => {
          if (signal.aborted) return { status: 'cancelled', answer: '', costUsd: null }
          if (choice.provider === 'openrouter') {
            // The confirmation named these models and no others.
            if (!request.choices.some(({ provider, model }) => provider === 'openrouter' && model === choice.model)) {
              throw new Error('Model not confirmed')
            }
            if (++paid > request.paidCalls) throw new Error('More paid requests than confirmed')
            // Decrypted right before each request (ADR 0006): clearing the key stops the remaining calls.
            const key = await secrets.read()
            return openRouterRunner({ key, model: choice.model, signal })(prompt, schema)
          }
          // A new turn id per CLI run: each session slot matches only the running turn.
          const turn = randomUUID()
          run.cliTurns.add(turn)
          return cliRunner(sessions, turn, request.workspaceId, request.locale, choice)(prompt, schema)
        })
      } finally {
        runs.delete(requestId)
        unwatch()
      }
    }
  }
}
