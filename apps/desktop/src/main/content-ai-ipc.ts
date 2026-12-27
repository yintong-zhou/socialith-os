import type { BrowserWindow, WebContents } from 'electron'
import { z } from 'zod'
import type { RunKind } from '../shared/activity'
import type { ProviderChoice, ProviderRunStatus } from '../shared/ai-provider'
import { generateFieldsRequest, type GenerateFieldsResult } from '../shared/content-fields'
import { IPC } from '../shared/ipc'
import { proposeWeekRequest, type ProposeWeekResult } from '../shared/plan'
import { generateScenesRequest, type GenerateScenesResult } from '../shared/scenes'
import type { SecretStore } from './agents/secret-store'
import { runJob, type StructuredRunner } from './agents/structured-runner'
import { createHandler, type IpcHandlers } from './ipc'
import { createProviderRuns, type Sessions } from './provider-runs'
import { imageTooLarge, prepareContentFields } from './services/content-fields'
import { getWorkspace } from './services/drafts'
import { prepareWeek } from './services/plan-week'
import { readPostImages } from './services/post-images'
import { statusOutcome, type RunTracker } from './services/run-tracker'
import { prepareScenes } from './services/scenes'
import { activeSkills } from './skills/catalog'
import type { Store } from './storage/store'

/** What the paid dialog says the request is for, by the skill stage of the run. */
const subjects = {
  en: { caption: 'the post text', reel: 'the Reel scenes', carousel: 'the carousel slides', plan: 'the editorial plan' },
  it: { caption: 'il testo del post', reel: 'le scene del Reel', carousel: 'le slide del carosello', plan: 'il piano editoriale' }
}

type Run = {
  kind: RunKind; stage: keyof typeof subjects['en']; workspaceId: string; choice: ProviderChoice; language: keyof typeof subjects
  /** Read once, so the history names the ones the prompt really followed. */
  skills: string[]
}

/**
 * The Content Studio generations with a provider choice (YIN-60): post text, scenes or slides, editorial plan. Each handler prepares its job
 * first, so the operator never confirms a charge that cannot happen, and without waiting, so an early cancel finds the run.
 * The renderer cancels with IPC.cancelAgentTurn, through the tracker shared with agent-ipc.ts.
 */
export function registerContentAi(
  ipc: IpcHandlers, origins: readonly string[], store: Store, window: () => BrowserWindow | null, sessions: Sessions, secrets: SecretStore,
  tracker: RunTracker
): void {
  const id = z.uuid()
  const locale = z.enum(['en', 'it'])
  const runs = createProviderRuns({ window, sessions, secrets, runs: tracker })

  function start<T extends { status: string }>(
    sender: WebContents, turnId: string, { kind, stage, workspaceId, choice, language, skills }: Run, work: (runner: StructuredRunner) => Promise<T>
  ) {
    return runs.start<T | { status: Exclude<ProviderRunStatus, 'completed'> }>(sender, turnId, {
      kind, choices: [choice], paidCalls: 1, subject: () => `${subjects[language][stage]} in ${getWorkspace(store, workspaceId).name}`,
      workspaceId, locale: language, skills
    }, (status) => ({ status }), (runners) => work(runners(choice)), ({ status }) => statusOutcome(status))
  }

  ipc.handle(IPC.generateContentFields, (event, ...input) => createHandler(origins, z.tuple([id, id, generateFieldsRequest, locale]),
    (turnId, workspaceId, request, language): Promise<GenerateFieldsResult> => {
      const { choice } = request
      const skills = activeSkills(store, 'caption')
      const job = prepareContentFields(store, workspaceId, request, language, skills, (assetIds) => readPostImages(store, workspaceId, assetIds))
      return start(event.sender, turnId, { kind: 'contentFields', stage: 'caption', workspaceId, choice, language, skills },
        (runner) => runJob(runner, choice.provider, job).catch(imageTooLarge))
    })(event, ...input))

  ipc.handle(IPC.generateScenes, (event, ...input) => createHandler(origins, z.tuple([id, id, generateScenesRequest, locale]),
    (turnId, workspaceId, request, language): Promise<GenerateScenesResult> => {
      const { choice, format } = request
      const skills = activeSkills(store, format)
      const job = prepareScenes(store, workspaceId, request, language, skills)
      return start(event.sender, turnId, { kind: 'scenes', stage: format, workspaceId, choice, language, skills },
        (runner) => runJob(runner, choice.provider, job))
    })(event, ...input))

  ipc.handle(IPC.proposeWeek, (event, ...input) => createHandler(origins, z.tuple([id, id, proposeWeekRequest, locale]),
    (turnId, workspaceId, request, language): ProposeWeekResult | Promise<ProposeWeekResult> => {
      const { choice } = request
      const skills = activeSkills(store, 'plan')
      const job = prepareWeek(store, workspaceId, request, language, skills)
      if ('status' in job) return job
      return start(event.sender, turnId, { kind: 'weekPlan', stage: 'plan', workspaceId, choice, language, skills },
        (runner) => runJob(runner, choice.provider, job))
    })(event, ...input))
}
