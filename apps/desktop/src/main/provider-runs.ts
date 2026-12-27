import { randomUUID } from 'node:crypto'
import { type BrowserWindow, type WebContents } from 'electron'
import { confirmInApp } from './confirm'
import { perMillion, type OpenRouterModel, type ProviderChoice } from '../shared/ai-provider'
import type { ReportStep, RunKind, RunOutcome } from '../shared/activity'
import { onPageLost } from './agent-ipc'
import { listOpenRouterModels, MAX_OUTPUT_TOKENS, openRouterRunner } from './agents/openrouter'
import type { SecretStore } from './agents/secret-store'
import type { createAgentSessions } from './agents/sessions'
import type { StructuredRunner } from './agents/structured-runner'
import { logProviderOutcome } from './services/app-log'
import { cliRunner } from './services/niche-validation'
import type { RunTracker } from './services/run-tracker'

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

const cancelledRun = { status: 'cancelled', answer: '', costUsd: null } as const

type Refusal = 'declined' | 'configuration_rejected' | 'model_unavailable' | 'not_configured'
type RunRequest = {
  kind: RunKind
  /** Every model the run can use. */
  choices: ProviderChoice[]
  /** The most OpenRouter requests it can make. The dialog states it and the runner enforces it. */
  paidCalls: number
  /** What the dialog says the requests are for. */
  subject: () => string
  /** The CLIs need one to open their session; no workspace data is added to the prompt. */
  workspaceId: string | null
  locale: Locale
  /** The pinned skills whose rules the prompt follows, for the history. */
  skills?: string[]
}

/**
 * The only way a feature with a provider choice reaches a model (ADR 0006). Runners exist only after the paid gate, so no
 * caller can skip it. A run is cancelled by its request id or when its page goes away.
 */
export function createProviderRuns({ window, sessions, secrets, runs }: {
  window: () => BrowserWindow | null; sessions: Sessions; secrets: SecretStore; runs: Pick<RunTracker, 'track' | 'cancel'>
}) {
  /**
   * Fails closed: every OpenRouter model must be in the freshly fetched, priced list, so the dialog never says
   * "price unavailable" and a compromised renderer cannot pick an unlisted or variable-price router.
   */
  async function confirmPaid(request: RunRequest, signal: AbortSignal, report: ReportStep): Promise<'allowed' | Refusal | 'cancelled'> {
    const { choices, paidCalls, subject, locale } = request
    const models = [...new Set(choices.filter(({ provider }) => provider === 'openrouter').map(({ model }) => model))]
    if (models.length === 0) return 'allowed'
    // No consent for a charge that cannot happen.
    const configured = await secrets.isConfigured()
    if (signal.aborted) return 'cancelled'
    if (!configured) return 'not_configured'
    const owner = window()
    if (!owner) return 'declined'
    const labels = consent[locale]
    const listed = await listOpenRouterModels({ signal })
    if (signal.aborted) return 'cancelled'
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
    // One dialog for the whole run, so the step has no source.
    report('confirming')
    const allowed = await confirmInApp(owner, {
      title: labels.title, message: labels.message(subject(), paidCalls),
      detail: [...lines, labels.cap(MAX_OUTPUT_TOKENS)].join('\n'), cancel: labels.cancel, confirm: labels.allow, locale
    })
    return signal.aborted ? 'cancelled' : allowed ? 'allowed' : 'declined'
  }

  /** One request to one model. The caller has checked the signal and the number of paid requests. */
  async function ask(
    choice: ProviderChoice, [prompt, schema, images]: Parameters<StructuredRunner>, request: RunRequest, { signal, turns, report }: {
      signal: AbortSignal; turns: Set<string>; report: ReportStep
    }
  ) {
    report('preparing')
    if (choice.provider === 'openrouter') {
      // Never dropped in silence: the answer would be about images the model did not see.
      if (images) throw new Error('OpenRouter runs are text only')
      // The confirmation named these models and no others.
      if (!request.choices.some(({ provider, model }) => provider === 'openrouter' && model === choice.model)) {
        throw new Error('Model not confirmed')
      }
      // Decrypted right before each request (ADR 0006): clearing the key stops the remaining calls.
      const key = await secrets.read()
      if (signal.aborted) return cancelledRun
      return openRouterRunner({ key, model: choice.model, signal, onStep: report })(prompt, schema)
    }
    // A new turn id per CLI run: each session slot matches only the running turn.
    const turn = randomUUID()
    turns.add(turn)
    return cliRunner(sessions, turn, request.workspaceId ?? '', request.locale, choice, report)(prompt, schema, images)
  }

  return {
    cancel: (requestId: string): void => runs.cancel(requestId),
    /** The tracker refuses a duplicate id, and honors a cancel from here on, also while the dialog is open. */
    start<T>(
      sender: WebContents, requestId: string, request: RunRequest,
      refused: (status: Refusal | 'cancelled') => T, work: (runners: (choice: ProviderChoice) => StructuredRunner) => Promise<T>,
      outcome: (result: T) => RunOutcome
    ): Promise<T> {
      const [first, ...others] = request.choices
      const single = first && others.every(({ provider, model }) => provider === first.provider && model === first.model) ? first : undefined
      const meta = {
        id: requestId, kind: request.kind, workspaceId: request.workspaceId, provider: single?.provider ?? null, model: single?.model ?? null,
        skills: request.skills ?? null
      }
      return runs.track(meta, async (report, signal) => {
        const turns = new Set<string>()
        signal.addEventListener('abort', () => { for (const turn of turns) sessions.cancel(turn) }, { once: true })
        // A reload or a renderer crash keeps the WebContents: watch those too, so paid calls never run orphaned.
        const unwatch = onPageLost(sender, () => runs.cancel(requestId))
        try {
          const consented = await confirmPaid(request, signal, report)
          if (signal.aborted) return refused('cancelled')
          if (consented !== 'allowed') {
            // A list that could not be fetched is already in the log.
            if (consented !== 'configuration_rejected') logProviderOutcome('openrouter', consented)
            return refused(consented)
          }
          let paid = 0
          return await work((choice) => async (...input) => {
            if (signal.aborted) return cancelledRun
            if (choice.provider === 'openrouter' && ++paid > request.paidCalls) throw new Error('More paid requests than confirmed')
            const { provider, model } = choice
            const sourced: ReportStep = single ? report : (step, detail) => report(step, { ...detail, source: { provider, model } })
            try {
              return await ask(choice, input, request, { signal, turns, report: sourced })
            } finally {
              if (!single) sourced('finished')
            }
          })
        } finally {
          unwatch()
        }
        // After a cancel the result can still hold what other models had finished, so it is returned as it is.
      }, { outcome: (result, cancelled) => cancelled ? 'cancelled' : outcome(result) })
    }
  }
}
