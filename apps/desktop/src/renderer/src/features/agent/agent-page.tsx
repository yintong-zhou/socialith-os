import { useEffect, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { AgentAccount, AgentSettings, ClaudeSettings } from '../../../../shared/agent'
import { ApiKeySettings } from './api-key-settings'
import { DefaultModels } from './default-models'

type Agent = 'codex' | 'claude'
type Settings = AgentSettings | ClaudeSettings

const calls: Record<Agent, { inspect: () => Promise<Settings>; choose: () => Promise<Settings>; useDetected: () => Promise<Settings> }> = {
  codex: {
    inspect: () => window.socialith.inspectAgent(),
    choose: () => window.socialith.chooseCodexExecutable(),
    useDetected: () => window.socialith.saveDetectedCodexExecutable()
  },
  claude: {
    inspect: () => window.socialith.inspectClaude(),
    choose: () => window.socialith.chooseClaudeExecutable(),
    useDetected: () => window.socialith.saveDetectedClaudeExecutable()
  }
}

/** Settings → AI providers: setup only. No control here starts a conversation or a terminal session. */
export function AgentPage({ workspaceId }: { workspaceId: string }) {
  const { m } = useI18n()
  const [keyChanges, setKeyChanges] = useState(0)
  return (
    <div className="grid grid-cols-1 gap-5">
      <header className="grid gap-1">
        <div className="flex items-center gap-1">
          <h1 className="text-section-title">{m.agent.title}</h1>
          <InfoNote about={m.agent.title}><p>{m.notes.measure.settings.providers}</p></InfoNote>
        </div>
        <p className="text-text-secondary">{m.agent.intro}</p>
      </header>
      <AgentSetup agent="codex" />
      <AgentSetup agent="claude" />
      <ApiKeySettings provider="openRouter" onChange={() => setKeyChanges((count) => count + 1)} />
      <ApiKeySettings provider="elevenLabs" />
      <DefaultModels workspaceId={workspaceId} keyChanges={keyChanges} />
    </div>
  )
}

function Step({ n, title, note, done, doneLabel, children }: { n: number; title: string; note?: string; done: boolean; doneLabel: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2">
      <span aria-hidden className={cn('flex size-6 items-center justify-center rounded-full border text-caption',
        done ? 'border-success/30 bg-success/12 text-success' : 'text-text-secondary')}>
        {done ? <Check className="size-3.5" /> : n}
      </span>
      <div className="grid grid-cols-1 gap-2">
        <div className="flex items-center gap-1">
          <h3 className="text-sm leading-6 font-semibold">{title}{done && <span className="sr-only"> ({doneLabel})</span>}</h3>
          {note && <InfoNote about={title}><p>{note}</p></InfoNote>}
        </div>
        {children}
      </div>
    </li>
  )
}

/**
 * The same three steps for Codex and Claude Code, always in the same order: executable, sign-in, check.
 * Every check runs a status command, never a model.
 */
function AgentSetup({ agent }: { agent: Agent }) {
  const { m } = useI18n()
  const labels = m.agent
  const t = labels.account
  const notes = m.notes.measure.settings
  const [settings, setSettings] = useState<Settings | null>(null)
  const [failed, setFailed] = useState(false)
  const [checking, setChecking] = useState(false)
  const [opened, setOpened] = useState<boolean>()
  const name = agent === 'codex' ? labels.codex : labels.claude

  useEffect(() => {
    let active = true
    calls[agent].inspect().then((value) => { if (active) setSettings(value) }, () => { if (active) setFailed(true) })
    return () => { active = false }
  }, [agent])

  async function load(call: () => Promise<Settings>): Promise<void> {
    setFailed(false)
    try {
      setSettings(await call())
    } catch {
      setFailed(true)
    }
  }

  async function check(): Promise<void> {
    setChecking(true)
    await load(calls[agent].inspect)
    setChecking(false)
  }

  async function signIn(): Promise<void> {
    setOpened(await window.socialith.openAgentSignIn(agent).catch(() => false))
  }

  const describe = (account: AgentAccount | null): string => account
    ? t.statuses[account.status] + (account.plan ? ' · ' + (t.plans[account.plan] ?? account.plan) : '')
    : t.notChecked
  const executable = settings?.executable ?? null
  const account = settings?.account ?? null
  const pathWorks = Boolean(executable) && account?.status !== 'unavailable'
  const signedIn = account?.status === 'ready'

  return (
    <Card className="grid grid-cols-1 gap-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <h2 className="text-card-title">{name}</h2>
          <InfoNote about={name}><p>{notes[agent]}</p></InfoNote>
        </div>
        {settings && <StatusBadge status={signedIn ? 'approved' : 'inReview'} label={signedIn ? t.ready : t.incomplete} />}
      </div>
      <div className="grid gap-1 text-sm text-text-secondary">{labels.needs[agent].map((text) => <p key={text}>{text}</p>)}</div>
      {failed && <p role="alert" className="text-sm text-danger">{labels.statuses.error}</p>}
      <ol className="grid gap-5">
        <Step n={1} title={t.steps.executable} note={notes.executable(name)} done={pathWorks} doneLabel={t.done}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <code className="min-w-0 truncate text-sm text-text-secondary">{executable ?? labels.notChosen}</code>
            <Button variant="secondary" onClick={() => void load(calls[agent].choose)}>{labels.choose}</Button>
          </div>
          {settings && !executable && (settings.detected ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="min-w-0 text-sm text-text-secondary">{labels.detected} <code className="break-all">{settings.detected}</code></p>
              <Button variant="secondary" onClick={() => void load(calls[agent].useDetected)}>{labels.useDetected}</Button>
            </div>
          ) : <p className="text-sm text-text-secondary">{labels.notFound(name)}</p>)}
          {executable && !pathWorks && <p role="alert" className="text-sm text-danger">{t.broken}</p>}
        </Step>

        <Step n={2} title={t.steps.signIn} done={signedIn} doneLabel={t.done}>
          {!settings?.signInCommand ? <p className="text-sm text-text-muted">{t.chooseFirst}</p> : <>
            <p className="text-sm text-text-secondary">{signedIn ? t.signedIn : t.signInHint(name)}</p>
            <code className="block rounded-input bg-surface-raised p-3 text-caption break-all select-all">{settings.signInCommand}</code>
            <Button variant={signedIn ? 'secondary' : 'primary'} className="justify-self-start" onClick={() => void signIn()}>{t.signIn}</Button>
            {opened !== undefined && <p role="status" className="text-sm text-text-secondary">{opened ? t.opened : t.notOpened}</p>}
          </>}
        </Step>

        <Step n={3} title={t.steps.check} done={signedIn} doneLabel={t.done}>
          <dl className="grid gap-2 text-sm @md:grid-cols-[auto_1fr] @md:gap-x-4">
            <dt className="text-text-secondary">{t.app}</dt>
            <dd role="status" className={cn(signedIn ? 'text-success' : account?.status === 'unavailable' && 'text-danger')}>{describe(account)}</dd>
            <dt className="text-text-secondary">{t.usual(name)}</dt>
            <dd>{describe(settings?.usual ?? null)}</dd>
          </dl>
          <p className="text-caption text-text-muted">{t.usualHint}</p>
          <Button variant="secondary" className="justify-self-start" loading={checking} disabled={checking || !executable}
            onClick={() => void check()}>
            {checking ? t.checking : labels.check}
          </Button>
        </Step>
      </ol>
    </Card>
  )
}
