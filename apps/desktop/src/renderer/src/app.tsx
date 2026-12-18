import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { Sidebar } from '@/components/layout/sidebar'
import { Topbar } from '@/components/layout/topbar'
import { EmptyState } from '@/components/patterns/empty-state'
import { OverviewPage } from '@/features/overview/overview-page'
import { McpSettingsPage } from '@/features/settings/mcp-settings'
import { useTheme } from '@/hooks/use-theme'
import { useI18n } from '@/i18n'
import { fade } from '@/lib/motion'
import { modules, type ModuleId } from '@/modules'
import { sampleWorkspaces } from '@/sample-data'

export function App() {
  const { m } = useI18n()
  const { theme, toggleTheme } = useTheme()
  // ponytail: useState instead of a router; add one when screens need deep links or history.
  const [active, setActive] = useState<ModuleId>('overview')
  const [workspaceId, setWorkspaceId] = useState(sampleWorkspaces[0]!.id)
  const workspaceName = sampleWorkspaces.find((item) => item.id === workspaceId)?.name ?? ''
  const activeModule = modules.find((module) => module.id === active)!

  return (
    <div className="grid h-dvh grid-cols-[auto_minmax(0,1fr)]">
      <Sidebar active={active} onNavigate={setActive} workspaceId={workspaceId} onWorkspaceChange={setWorkspaceId} />
      <div className="flex min-h-0 flex-col">
        <Topbar workspaceName={workspaceName} pageTitle={m.nav[active]} theme={theme} onToggleTheme={toggleTheme} />
        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-8 md:px-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={active} {...fade}>
              {active === 'overview' ? (
                <OverviewPage onNavigate={setActive} />
              ) : active === 'settings' ? (
                <McpSettingsPage />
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
