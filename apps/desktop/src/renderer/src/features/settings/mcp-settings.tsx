import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InfoNote } from '@/components/ui/info-note'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { intlLocale, useI18n } from '@/i18n'
import { MCP_TOOLS, type McpAuditEvent, type McpSettings, type McpTool } from '../../../../shared/mcp'
import type { StudioWorkspace } from '../../../../shared/studio'

export function McpSettingsPage({ onWorkspacesChange }: { onWorkspacesChange: (items: StudioWorkspace[]) => void }) {
  const { locale, m } = useI18n()
  const labels = m.mcp
  const notes = m.notes.measure.settings
  const [settings, setSettings] = useState<McpSettings | null>(null)
  const [selected, setSelected] = useState('')
  const [name, setName] = useState('')
  const [tools, setTools] = useState<McpTool[]>([])
  const [events, setEvents] = useState<McpAuditEvent[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<'copied' | 'error' | undefined>()
  const workspaceId = settings?.listener?.workspaceId || selected || settings?.workspaces[0]?.id || ''
  const listener = settings?.listener
  const date = new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: 'short', timeStyle: 'short' })

  useEffect(() => {
    let active = true
    void window.socialith.inspectMcp().then((value) => {
      if (active) setSettings(value)
    }).catch(() => { if (active) setNotice('error') })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    if (workspaceId) {
      void window.socialith.readMcpAudit(workspaceId).then((value) => {
        if (active) setEvents(value)
      }).catch(() => { if (active) setNotice('error') })
    }
    return () => { active = false }
  }, [workspaceId, listener])

  async function run(operation: () => Promise<void>): Promise<void> {
    setBusy(true)
    setNotice(undefined)
    try {
      await operation()
    } catch {
      setNotice('error')
    } finally {
      setBusy(false)
    }
  }

  function createWorkspace(event: FormEvent): void {
    event.preventDefault()
    void run(async () => {
      const updated = await window.socialith.createMcpWorkspace(name)
      setSettings(updated)
      onWorkspacesChange(updated.workspaces)
      setName('')
    })
  }

  function grant(): void {
    void run(async () => {
      if (await window.socialith.grantMcpClient(workspaceId, tools, locale)) {
        setNotice('copied')
        setTools([])
        setSettings(await window.socialith.inspectMcp())
      }
    })
  }

  function revoke(clientId: string): void {
    void run(async () => {
      await window.socialith.revokeMcpClient(workspaceId, clientId)
      setSettings(await window.socialith.inspectMcp())
    })
  }

  function selectTool(tool: McpTool, add: boolean): void {
    setTools((current) => add ? [...current, tool] : current.filter((entry) => entry !== tool))
  }

  return (
    <div className="grid grid-cols-1 gap-5">
      <Card className="grid grid-cols-1 gap-4">
        <div className="flex items-center gap-1">
          <h1 className="text-section-title">{labels.title}</h1>
          <InfoNote about={labels.title}><p>{notes.mcp}</p></InfoNote>
        </div>
        {notice && (
          <p role={notice === 'error' ? 'alert' : 'status'} className="text-sm text-text-secondary">
            {labels[notice]}
          </p>
        )}
        {!settings && notice !== 'error' && <Skeleton label={m.studio.loading} rows={1} className="[&>div]:h-10" />}
        {settings && (
          <>
            {settings.workspaces.length === 0 ? (
              <form className="flex flex-wrap items-end gap-3" onSubmit={createWorkspace}>
                <label className="grid gap-1 text-label">
                  {labels.workspaceName}
                  <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={100} disabled={busy} />
                </label>
                <Button type="submit" disabled={busy || name.trim().length === 0} loading={busy}>{busy ? m.studio.saving : labels.createWorkspace}</Button>
              </form>
            ) : (
              <div className="flex flex-wrap items-end gap-3">
                <label className="grid min-w-0 gap-1 text-label">
                  {labels.workspace}
                  <NativeSelect value={workspaceId} onChange={(event) => { setEvents([]); setSelected(event.target.value) }}
                    disabled={busy || listener !== null}>
                    {settings.workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </NativeSelect>
                </label>
                <Button variant={listener ? 'secondary' : 'primary'} disabled={busy} onClick={() => {
                  void run(async () => {
                    setSettings(await window.socialith.setMcpWorkspace(listener ? null : workspaceId))
                    setSelected(workspaceId)
                    setTools([])
                  })
                }}>{listener ? labels.stop : labels.start}</Button>
                {listener && (
                  <code className="self-center text-sm break-all text-text-secondary">
                    {'http://127.0.0.1:' + listener.port + '/mcp'}
                  </code>
                )}
              </div>
            )}
            {listener?.environmentToken && <p className="text-sm text-text-secondary">{labels.environmentClient}</p>}
          </>
        )}
      </Card>

      {listener && (
        <Card className="grid grid-cols-1 gap-4">
          <div className="flex items-center gap-1">
            <h2 className="text-card-title">{labels.clients}</h2>
            <InfoNote about={labels.clients}><p>{notes.mcpClients}</p></InfoNote>
          </div>
          <fieldset className="grid gap-2 @md:grid-cols-2" disabled={busy}>
            <legend className="mb-2 text-label">{labels.tools}</legend>
            {MCP_TOOLS.map((tool) => (
              <label className="flex items-center gap-2 text-sm" key={tool}>
                <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={tools.includes(tool)}
                  onChange={(event) => selectTool(tool, event.target.checked)} />
                {labels.actions[tool]}
              </label>
            ))}
          </fieldset>
          <p className="text-sm text-text-secondary">{labels.tokenHint}</p>
          <Button className="justify-self-start" disabled={busy || tools.length === 0} onClick={grant}>
            {labels.grant}
          </Button>
          {listener.clients.length > 0 && (
            <ul className="divide-y divide-border">
              {listener.clients.map((client) => (
                <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={client.id}>
                  <div className="grid gap-1 text-sm">
                    <code>{client.id.slice(0, 8)}</code>
                    <span className="text-text-secondary">{client.tools.map((tool) => labels.actions[tool]).join(', ')}</span>
                    <span className="text-text-secondary">{labels.expires} {date.format(client.expiresAt)}</span>
                  </div>
                  <Button variant="danger" disabled={busy} onClick={() => revoke(client.id)}>{labels.revoke}</Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {workspaceId && (
        <Card className="grid grid-cols-1 gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <h2 className="text-card-title">{labels.audit}</h2>
              <InfoNote about={labels.audit}><p>{notes.mcpAudit}</p></InfoNote>
            </div>
            <Button variant="secondary" disabled={busy} onClick={() => {
              void run(async () => setEvents(await window.socialith.readMcpAudit(workspaceId)))
            }}>{labels.refresh}</Button>
          </div>
          {events.length === 0 ? <p className="text-sm text-text-secondary">{labels.emptyAudit}</p> : (
            <ul className="divide-y divide-border">
              {events.map((event) => (
                <li key={event.id} className="grid gap-1 py-2 text-sm @md:grid-cols-3">
                  <span className="grid min-w-0">
                    {labels.actions[event.operation as keyof typeof labels.actions] ?? event.operation}
                    {event.draftCaption !== null && (
                      <span className="truncate text-text-secondary">{event.draftCaption.trim().split('\n')[0] || m.studio.untitled}</span>
                    )}
                  </span>
                  <span>{labels.outcomes[event.outcome]} · {labels.actors[event.actorType]} {event.actorId.slice(0, 8)}</span>
                  <time className="text-text-secondary" dateTime={new Date(event.createdAt).toISOString()}>
                    {date.format(event.createdAt)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  )
}
