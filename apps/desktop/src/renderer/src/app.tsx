import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Sidebar } from '@/components/layout/sidebar'
import { Topbar } from '@/components/layout/topbar'
import { EmptyState } from '@/components/patterns/empty-state'
import { NativeSelect } from '@/components/ui/native-select'
import { ContentStudio, type StudioNavigation } from '@/features/content-studio/content-studio'
import { EditorialCalendar } from '@/features/editorial/editorial-calendar'
import { EditorialReviewDialog } from '@/features/editorial/review-dialog'
import { OverviewPage } from '@/features/overview/overview-page'
import { McpSettingsPage } from '@/features/settings/mcp-settings'
import { useTheme } from '@/hooks/use-theme'
import { useI18n } from '@/i18n'
import { fade } from '@/lib/motion'
import { modules, type ModuleId } from '@/modules'
import type { StudioWorkspace } from '../../shared/studio'

const activeWorkspaceKey = 'socialith.workspace'

export function App() {
  const { m } = useI18n()
  const { theme, toggleTheme } = useTheme()
  // ponytail: useState instead of a router; add one when screens need deep links or history.
  const [active, setActive] = useState<ModuleId>('overview')
  const [workspaces, setWorkspaces] = useState<StudioWorkspace[] | null>(null)
  const [workspaceError, setWorkspaceError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [reviewDraftId, setReviewDraftId] = useState<string>()
  const [calendarRefresh, setCalendarRefresh] = useState(0)
  const [selectedId, setSelectedId] = useState(() => localStorage.getItem(activeWorkspaceKey) ?? '')
  const workspace = workspaces?.find(({ id }) => id === selectedId) ?? workspaces?.[0]
  const studio = useRef<StudioNavigation>(null)
  const workspaceId = workspace?.id ?? ''
  const activeModule = modules.find((module) => module.id === active)!

  useEffect(() => {
    let active = true
    void window.socialith.listStudioWorkspaces().then((items) => {
      if (active) setWorkspaces(items)
    }).catch(() => { if (active) setWorkspaceError(true) })
    return () => { active = false }
  }, [attempt])

  function navigate(module: ModuleId): void {
    if (module === active) return
    if (studio.current) studio.current.leave(() => setActive(module))
    else setActive(module)
  }

  function selectWorkspace(id: string): void {
    localStorage.setItem(activeWorkspaceKey, id)
    setSelectedId(id)
  }

  function switchWorkspace(id: string): void {
    if (id === workspaceId) return
    const switchTo = () => { selectWorkspace(id); setActive('overview') }
    if (studio.current) studio.current.leave(switchTo)
    else switchTo()
  }

  async function createWorkspace(name: string): Promise<void> {
    const saved = await window.socialith.createStudioWorkspace(name)
    setWorkspaces((items) => [...(items ?? []).filter(({ id }) => id !== saved.id), saved])
    selectWorkspace(saved.id)
  }

  return (
    <div className="grid h-dvh grid-cols-[auto_minmax(0,1fr)]">
      <Sidebar active={active} onNavigate={navigate} workspaces={workspaces ?? []}
        workspaceId={workspaceId} onWorkspaceChange={switchWorkspace} />
      <div className="flex min-h-0 flex-col">
        <Topbar workspaceName={workspace?.name ?? ''} pageTitle={m.nav[active]} theme={theme} onToggleTheme={toggleTheme} />
        {Boolean(workspaces?.length) && (
          <div className="border-b px-4 py-2 xl:hidden">
            <NativeSelect className="max-w-full" aria-label={m.studio.workspace} value={workspaceId}
              onChange={(event) => switchWorkspace(event.target.value)}>
              {workspaces?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </NativeSelect>
          </div>
        )}
        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-8 md:px-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={active} {...fade}>
              {active === 'overview' ? (
                <OverviewPage onNavigate={navigate} />
              ) : active === 'settings' ? (
                <McpSettingsPage onWorkspacesChange={setWorkspaces} />
              ) : active === 'contentStudio' ? (
                workspaces ? <ContentStudio ref={studio} workspaceId={workspaceId} onCreate={createWorkspace} onReview={setReviewDraftId} /> :
                  <p role="status">{workspaceError ? m.studio.errors.operationFailed : m.studio.loading}{workspaceError && (
                    <button className="ml-2 underline" type="button" onClick={() => { setWorkspaceError(false); setAttempt(attempt + 1) }}>
                      {m.studio.retry}
                    </button>
                  )}</p>
              ) : active === 'publishing' ? (
                <EditorialCalendar key={workspaceId} workspace={workspace} refresh={calendarRefresh} onReview={setReviewDraftId} />
              ) : (
                <EmptyState
                  icon={activeModule.icon}
                  title={m.empty.title(m.nav[active])}
                  body={m.empty.body}
                  action={m.empty.back}
                  onAction={() => navigate('overview')}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      {workspace && reviewDraftId && <EditorialReviewDialog key={reviewDraftId} workspace={workspace} draftId={reviewDraftId}
        onClose={() => {
          setReviewDraftId(undefined)
          setCalendarRefresh((value) => value + 1)
        }} />}
    </div>
  )
}
