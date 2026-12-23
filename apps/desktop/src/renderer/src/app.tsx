import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Sidebar } from '@/components/layout/sidebar'
import { Topbar } from '@/components/layout/topbar'
import { EmptyState } from '@/components/patterns/empty-state'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { AnalyticsPage } from '@/features/analytics/analytics-page'
import { ContentStudio, WorkspaceForm, type DraftStart, type StudioNavigation } from '@/features/content-studio/content-studio'
import { EditorialCalendar } from '@/features/editorial/editorial-calendar'
import { EditorialReviewDialog } from '@/features/editorial/review-dialog'
import { OverviewPage } from '@/features/overview/overview-page'
import { BrandPanel } from '@/features/research/brand-panel'
import { ResearchPage } from '@/features/research/research-page'
import { ProfileSetup } from '@/features/profile/profile-setup'
import { UnlockScreen } from '@/features/profile/unlock-screen'
import { SettingsPage, type SettingsSectionId } from '@/features/settings/settings-page'
import { StrategyPage } from '@/features/strategy/strategy-page'
import { useTheme, type Theme } from '@/hooks/use-theme'
import { useI18n } from '@/i18n'
import { fade } from '@/lib/motion'
import { modules, type ModuleId } from '@/modules'
import type { LocalProfile } from '../../shared/profile'
import type { StudioWorkspace } from '../../shared/studio'

const activeWorkspaceKey = 'socialith.workspace'

export function App() {
  const { m } = useI18n()
  // Initialized above the gate so the setup page also applies the stored theme.
  const { theme, toggleTheme } = useTheme()
  const [profile, setProfile] = useState<LocalProfile | null | undefined>()
  const [profileError, setProfileError] = useState(false)
  const [profileAttempt, setProfileAttempt] = useState(0)
  const [locked, setLocked] = useState(false)

  // Main refuses every call but the lock channels while locked, so ask for the lock state first.
  useEffect(() => {
    let current = true
    void window.socialith.appLockStatus().then(async (status) => {
      if (!current) return
      setLocked(status.locked)
      if (status.locked) return
      const value = await window.socialith.readProfile()
      if (current) setProfile(value)
    }).catch(() => { if (current) setProfileError(true) })
    return () => { current = false }
  }, [profileAttempt])

  if (locked) return <UnlockScreen onUnlocked={() => { setLocked(false); setProfileAttempt((value) => value + 1) }} />
  if (profile) return <AppShell profile={profile} onProfileChange={setProfile} theme={theme} onToggleTheme={toggleTheme} />
  if (profile === null) return <ProfileSetup onCreated={setProfile} />
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="flex items-center gap-3 text-sm text-text-secondary">
        <p role={profileError ? 'alert' : 'status'}>{profileError ? m.profile.loadError : m.profile.loading}</p>
        {profileError && (
          <Button variant="secondary" onClick={() => { setProfileError(false); setProfileAttempt((value) => value + 1) }}>
            {m.profile.retry}
          </Button>
        )}
      </div>
    </main>
  )
}

type AppShellProps = {
  profile: LocalProfile
  onProfileChange: (profile: LocalProfile) => void
  theme: Theme
  onToggleTheme: () => void
}

function AppShell({ profile, onProfileChange, theme, onToggleTheme }: AppShellProps) {
  const { m } = useI18n()
  // ponytail: useState instead of a router; add one when screens need deep links or history.
  const [active, setActive] = useState<ModuleId>('overview')
  const main = useRef<HTMLElement>(null)
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>('profile')
  const [workspaces, setWorkspaces] = useState<StudioWorkspace[] | null>(null)
  const [workspaceError, setWorkspaceError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [reviewDraftId, setReviewDraftId] = useState<string>()
  const [recordReviewId, setRecordReviewId] = useState<string>()
  const [calendarAt, setCalendarAt] = useState<number>()
  const [draftStart, setDraftStart] = useState<{ workspaceId: string; start: DraftStart }>()
  const [addingResearchWorkspace, setAddingResearchWorkspace] = useState(false)
  const [chosenScope, setChosenScope] = useState<'workspace' | 'profile'>()
  const [calendarRefresh, setCalendarRefresh] = useState(0)
  const [selectedId, setSelectedId] = useState(() => localStorage.getItem(activeWorkspaceKey) ?? '')
  const workspace = workspaces?.find(({ id }) => id === selectedId) ?? workspaces?.[0]
  const studio = useRef<StudioNavigation>(null)
  const workspaceId = workspace?.id ?? ''
  // The profile is the default only once there is surely no workspace: a late list must not swap the panel, nor a failed one stay hidden.
  const researchScope = chosenScope ?? (workspaces?.length === 0 ? 'profile' : 'workspace')
  const activeModule = modules.find((module) => module.id === active)!

  useEffect(() => {
    let active = true
    void window.socialith.listStudioWorkspaces().then((items) => {
      if (active) setWorkspaces(items)
    }).catch(() => { if (active) setWorkspaceError(true) })
    return () => { active = false }
  }, [attempt])

  function navigate(module: ModuleId, section?: SettingsSectionId): void {
    if (module === active) { if (section) setSettingsSection(section); return }
    const changeModule = () => {
      if (section) setSettingsSection(section)
      setDraftStart(undefined)
      setRecordReviewId(undefined)
      setCalendarAt(undefined)
      setAddingResearchWorkspace(false)
      setActive(module)
    }
    if (studio.current) studio.current.leave(changeModule)
    else changeModule()
  }

  function selectWorkspace(id: string): void {
    localStorage.setItem(activeWorkspaceKey, id)
    setSelectedId(id)
    setDraftStart(undefined)
    setRecordReviewId(undefined)
    setAddingResearchWorkspace(false)
    setChosenScope(undefined)
  }

  /** Keeps the active workspace selected by id. As a mere first in the list, a rename could move another one into its place. */
  function changeWorkspaces(items: StudioWorkspace[]): void {
    setWorkspaces(items)
    const next = items.find(({ id }) => id === workspaceId) ?? items[0]
    if (next?.id !== selectedId) selectWorkspace(next?.id ?? '')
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

  const workspaceLoading = (
    <p role={workspaceError ? 'alert' : 'status'}>{workspaceError ? m.studio.errors.operationFailed : m.studio.loading}{workspaceError && (
      <button className="ml-2 underline" type="button" onClick={() => { setWorkspaceError(false); setAttempt(attempt + 1) }}>
        {m.studio.retry}
      </button>
    )}</p>
  )

  return (
    <div className="grid h-dvh grid-cols-[auto_minmax(0,1fr)]">
      <Sidebar active={active} onNavigate={navigate} workspaces={workspaces ?? []}
        workspaceId={workspaceId} onWorkspaceChange={switchWorkspace} />
      <div className="flex min-h-0 flex-col">
        <Topbar workspaceName={workspace?.name ?? ''} pageTitle={m.nav[active]} theme={theme} onToggleTheme={onToggleTheme}
          profileName={profile.displayName} onOpenProfile={() => navigate('settings', 'profile')} />
        {Boolean(workspaces?.length) && (
          <div className="border-b px-4 py-2 xl:hidden">
            <NativeSelect className="max-w-full" aria-label={m.studio.workspace} value={workspaceId}
              onChange={(event) => switchWorkspace(event.target.value)}>
              {workspaces?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </NativeSelect>
          </div>
        )}
        <main ref={main} className="relative min-h-0 flex-1 overflow-y-auto px-4 py-8 md:px-8">
          {/* A new module starts at the top, once the old one has faded out. */}
          <AnimatePresence mode="wait" initial={false} onExitComplete={() => main.current?.scrollTo(0, 0)}>
            <motion.div key={active} {...fade}>
              {active === 'overview' ? (
                <OverviewPage workspace={workspace} workspacesLoading={!workspaces && workspaceLoading} refresh={calendarRefresh}
                  onNavigate={navigate} onOpenAccounts={() => navigate('settings', 'workspaces')} onReview={setReviewDraftId}
                  onOpenCalendar={(at) => { setCalendarAt(at); setActive('publishing') }} />
              ) : active === 'settings' ? (
                <SettingsPage section={settingsSection} onSectionChange={setSettingsSection}
                  profile={profile} onProfileChange={onProfileChange} workspaces={workspaces} workspacesLoading={workspaceLoading}
                  onCreateWorkspace={createWorkspace} onWorkspacesChange={changeWorkspaces} workspaceId={workspaceId} />
              ) : active === 'contentStudio' ? (
                workspaces ? <ContentStudio key={workspaceId} ref={studio} workspaceId={workspaceId} workspaceName={workspace?.name ?? ''} onCreate={createWorkspace}
                  onReview={setReviewDraftId} initialStart={draftStart?.workspaceId === workspaceId ? draftStart.start : undefined} /> : workspaceLoading
              ) : active === 'research' ? (
                <div className="space-y-5">
                  <header className="flex flex-wrap items-center justify-between gap-2">
                    <h1 className="text-page-title">{m.nav.research}</h1>
                    <div role="group" aria-label={m.research.scope} className="flex flex-wrap gap-1">
                      {(['workspace', 'profile'] as const).map((value) => (
                        <Button key={value} variant={researchScope === value ? 'secondary' : 'ghost'} aria-pressed={researchScope === value}
                          onClick={() => setChosenScope(value)}>{m.research.scopes[value]}</Button>
                      ))}
                    </div>
                  </header>
                  {researchScope === 'profile' ? <BrandPanel onOpenAgent={() => navigate('settings', 'ai')} />
                    : workspace ? <ResearchPage key={workspaceId} workspaceId={workspaceId} onAddWorkspace={() => setAddingResearchWorkspace(true)}
                      onOpenAgent={() => navigate('settings', 'ai')} onOpenStrategy={() => navigate('strategy')}
                      workspaceForm={addingResearchWorkspace && <WorkspaceForm onCreate={createWorkspace} onCancel={() => setAddingResearchWorkspace(false)} />}
                      onCreateDraft={(idea) => { setDraftStart({ workspaceId, start: { idea } }); setActive('contentStudio') }} />
                      : workspaces ? <WorkspaceForm onCreate={createWorkspace} /> : workspaceLoading}
                </div>
              ) : active === 'strategy' ? (
                workspace ? <StrategyPage key={workspaceId} workspace={workspace} workspaces={workspaces ?? []}
                  onOpenSettings={(section) => navigate('settings', section)} /> :
                  <section className="space-y-4">
                    <h1 className="text-page-title">{m.nav.strategy}</h1>
                    {workspaces ? <WorkspaceForm onCreate={createWorkspace} /> : workspaceLoading}
                  </section>
              ) : active === 'publishing' ? (
                <EditorialCalendar key={workspaceId} workspace={workspace} refresh={calendarRefresh} initialAt={calendarAt} onReview={setReviewDraftId}
                  onRecord={(reviewId) => { setRecordReviewId(reviewId); setActive('analytics') }} onOpenStrategy={() => navigate('strategy')}
                  onCreateDraft={(slot) => { setDraftStart({ workspaceId, start: { idea: slot.idea ?? undefined, slot } }); setActive('contentStudio') }} />
              ) : active === 'analytics' ? (
                workspace ? <AnalyticsPage key={workspaceId} workspace={workspace} initialReviewId={recordReviewId}
                  onOpenPublishing={() => navigate('publishing')} onOpenAccounts={() => navigate('settings', 'workspaces')} /> :
                  <section className="space-y-4">
                    <h1 className="text-page-title">{m.nav.analytics}</h1>
                    {workspaces ? <WorkspaceForm onCreate={createWorkspace} /> : workspaceLoading}
                  </section>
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
