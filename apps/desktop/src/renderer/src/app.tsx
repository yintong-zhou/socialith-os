import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Sidebar } from '@/components/layout/sidebar'
import { Topbar } from '@/components/layout/topbar'
import { EmptyState } from '@/components/patterns/empty-state'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { OverviewPage } from '@/features/overview/overview-page'
import { ResearchPage, ResearchWorkspaceForm } from '@/features/research/research-page'
import { McpSettingsPage } from '@/features/settings/mcp-settings'
import { useTheme } from '@/hooks/use-theme'
import { useI18n } from '@/i18n'
import { fade } from '@/lib/motion'
import { modules, type ModuleId } from '@/modules'
import type { WorkspaceSummary } from '../../shared/ipc'

const workspaceKey = 'socialith.workspace'

export function App() {
  const { m } = useI18n()
  const { theme, toggleTheme } = useTheme()
  // ponytail: useState instead of a router; add one when screens need deep links or history.
  const [active, setActive] = useState<ModuleId>('overview')
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>()
  const [selected, setSelected] = useState(() => localStorage.getItem(workspaceKey) ?? '')
  const [addingWorkspace, setAddingWorkspace] = useState(false)
  const [workspaceError, setWorkspaceError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const workspace = workspaces?.find(({ id }) => id === selected) ?? workspaces?.[0]
  const activeModule = modules.find((module) => module.id === active)!

  useEffect(() => {
    let active = true
    void window.socialith.listWorkspaces().then((items) => {
      if (active) setWorkspaces(items)
    }).catch(() => { if (active) setWorkspaceError(true) })
    return () => { active = false }
  }, [attempt])

  function selectWorkspace(id: string): void {
    localStorage.setItem(workspaceKey, id)
    setSelected(id)
    setAddingWorkspace(false)
  }

  async function createWorkspace(name: string): Promise<void> {
    const saved = await window.socialith.createWorkspace(name)
    setWorkspaces((items = []) => [...items.filter(({ id }) => id !== saved.id), saved])
    selectWorkspace(saved.id)
  }

  return (
    <div className="grid h-dvh grid-cols-[auto_minmax(0,1fr)]">
      <Sidebar active={active} onNavigate={setActive} workspaces={workspaces ?? []}
        workspaceId={workspace?.id ?? ''} onWorkspaceChange={selectWorkspace} />
      <div className="flex min-h-0 flex-col">
        <Topbar workspaceName={workspace?.name ?? ''} pageTitle={m.nav[active]} theme={theme} onToggleTheme={toggleTheme} />
        {workspace && <div className="border-b px-4 py-2 xl:hidden">
          <NativeSelect aria-label={m.shell.workspace} value={workspace.id} onChange={(event) => selectWorkspace(event.target.value)}>
            {workspaces?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </NativeSelect>
        </div>}
        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-8 md:px-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={active} {...fade}>
              {active === 'overview' ? (
                <OverviewPage onNavigate={setActive} />
              ) : active === 'settings' ? (
                <McpSettingsPage onWorkspacesChange={setWorkspaces} />
              ) : active === 'research' ? (
                <div className="space-y-5">
                  {workspace ? <ResearchPage key={workspace.id} workspaceId={workspace.id} onAddWorkspace={() => setAddingWorkspace(true)}
                    workspaceForm={addingWorkspace && <ResearchWorkspaceForm onCreate={createWorkspace} onCancel={() => setAddingWorkspace(false)} />} /> :
                      <h1 className="text-page-title">{m.nav.research}</h1>}
                  {!workspaces && (workspaceError ? <div className="flex flex-wrap items-center gap-2">
                    <p role="alert">{m.research.operationFailed}</p>
                    <Button variant="secondary" onClick={() => { setWorkspaceError(false); setAttempt((value) => value + 1) }}>{m.research.retry}</Button>
                  </div> : <p role="status">{m.research.loading}</p>)}
                  {workspaces?.length === 0 && <ResearchWorkspaceForm onCreate={createWorkspace} />}
                </div>
              ) : (
                <EmptyState
                  icon={activeModule.icon}
                  title={m.empty.title(m.nav[active])}
                  body={m.empty.body}
                  action={m.empty.back}
                  onAction={() => setActive('overview')}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  )
}
