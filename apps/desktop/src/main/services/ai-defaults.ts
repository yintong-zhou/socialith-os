import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { aiDefaults, type AiDefaults, type AiDefaultsPatch } from '../../shared/ai-defaults'

/** Default model per provider (YIN-67), in its own file because agent-settings.json is rewritten whole. A missing or invalid file means no defaults. */
export function createAiDefaults(file: string) {
  // Synchronous, so a turn that reads its default can still be cancelled from the moment it is requested.
  function read(): AiDefaults {
    try {
      return aiDefaults.parse(JSON.parse(readFileSync(file, 'utf8')))
    } catch {
      return { codex: null, openRouter: null }
    }
  }

  return {
    read,
    save(patch: AiDefaultsPatch): AiDefaults {
      const saved = read()
      const next: AiDefaults = {
        codex: patch.codex === undefined ? saved.codex : patch.codex,
        openRouter: patch.openRouter === undefined ? saved.openRouter : patch.openRouter
      }
      writeFileSync(file + '.tmp', JSON.stringify(next), 'utf8')
      renameSync(file + '.tmp', file)
      return next
    }
  }
}

/** Turn options for features without their own model picker. */
export function codexTurnOptions({ codex }: AiDefaults): { model?: string; effort?: string } {
  return codex ? { model: codex.model, ...(codex.effort && { effort: codex.effort }) } : {}
}
