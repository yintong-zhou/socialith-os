import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { CliProvider } from '../../shared/ai-provider'
import { aiDefaults, type AiDefaults, type AiDefaultsPatch, type SavedChoice } from '../../shared/ai-defaults'

/** Values left undefined keep the saved ones. */
function merge<T extends object>(saved: T, patch: { [K in keyof T]?: T[K] | undefined }): T {
  return { ...saved, ...Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) }
}

/**
 * Default model per provider (YIN-67) and per section (YIN-68), in their own file because agent-settings.json is
 * rewritten whole. A missing file or invalid content means no defaults. Any other read error is thrown: a busy file must
 * neither change the model of a run nor let a save replace the saved entries with nulls.
 */
export function createAiDefaults(file: string) {
  // Synchronous, so a turn that reads its default can still be cancelled from the moment it is requested.
  function read(): AiDefaults {
    try {
      return aiDefaults.parse(JSON.parse(readFileSync(file, 'utf8')))
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException
      if (code && code !== 'ENOENT') throw error
      return aiDefaults.parse({})
    }
  }

  return {
    read,
    save({ sections = {}, ...providers }: AiDefaultsPatch): AiDefaults {
      const saved = read()
      const next: AiDefaults = { ...merge(saved, providers), sections: merge(saved.sections, sections) }
      writeFileSync(file + '.tmp', JSON.stringify(next), 'utf8')
      renameSync(file + '.tmp', file)
      return next
    }
  }
}

/**
 * Turn options for features without their own model picker. No choice means the Codex default. The provider always travels
 * with its model, so a Claude choice cannot run on Codex.
 */
export function cliTurnOptions(choice: SavedChoice | null): { provider?: CliProvider; model?: string; effort?: string } {
  if (!choice) return {}
  if (choice.provider === 'openrouter') throw new Error('Not a CLI provider')
  return { provider: choice.provider, model: choice.model, ...(choice.effort && { effort: choice.effort }) }
}
