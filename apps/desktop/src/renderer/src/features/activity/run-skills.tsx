import { useEffect, useState } from 'react'
import { usePageShown } from '@/components/layout/kept-pages'
import { useI18n } from '@/i18n'
import { INSTAGRAM_SKILLS, STAGE_SKILLS, type AiStage } from '../../../../shared/skills'

/** Two panels of one page can list the same skill: a switch changed in one is read again by the others. */
const CHANGED = 'socialith:skills-changed'

/**
 * The skills an AI run of this stage follows, before it starts (YIN-80). The switch is the one of Settings › Skills, so it applies
 * everywhere. Main reads it again when the run starts, and the history keeps what the run really used.
 */
export function RunSkills({ stage, busy }: { stage: AiStage; busy: boolean }) {
  const { m } = useI18n()
  const t = m.skills
  const names: readonly string[] = STAGE_SKILLS[stage]
  const purposes: Partial<Record<string, string>> = t.purposes
  const [enabled, setEnabled] = useState<Record<string, boolean>>()
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<'loadError' | 'saveError'>()

  useEffect(() => {
    let active = true
    window.socialith.listPinnedSkills().then((sources) => {
      if (!active) return
      setEnabled(Object.fromEntries(sources.filter(({ id }) => id === INSTAGRAM_SKILLS).flatMap(({ skills }) => skills).map((skill) => [skill.name, skill.enabled])))
      setError(undefined)
    }, () => { if (active) setError('loadError') })
    return () => { active = false }
  }, [attempt])
  usePageShown(() => setAttempt((value) => value + 1))
  useEffect(() => {
    const reload = () => setAttempt((value) => value + 1)
    window.addEventListener(CHANGED, reload)
    return () => window.removeEventListener(CHANGED, reload)
  }, [])

  async function toggle(skillName: string, on: boolean): Promise<void> {
    setSaving(true)
    setError(undefined)
    try {
      await window.socialith.setSkillEnabled({ sourceId: INSTAGRAM_SKILLS, skillName }, on)
      setEnabled((current) => ({ ...current, [skillName]: on }))
      window.dispatchEvent(new Event(CHANGED))
    } catch { setError('saveError') } finally { setSaving(false) }
  }

  return (
    <fieldset className="grid gap-1">
      <legend className="mb-1 text-label">{t.followed}</legend>
      {names.map((name) => (
        <label key={name} className="flex items-start gap-2 text-caption text-text-secondary">
          <input type="checkbox" role="switch" className="mt-0.5 size-4 shrink-0 accent-primary" checked={enabled?.[name] ?? false}
            disabled={busy || saving || !enabled} onChange={(event) => void toggle(name, event.target.checked)} />
          <span className="min-w-0"><span className="font-mono text-text">{name}</span>: {purposes[name]}</span>
        </label>
      ))}
      <p className="text-caption text-text-muted">{t.followedHint}</p>
      {error && <p role="alert" className="text-caption text-danger">{t[error]}</p>}
    </fieldset>
  )
}
