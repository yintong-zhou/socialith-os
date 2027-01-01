import { useEffect, useRef, useState, type ReactNode } from 'react'
import { KeptPages } from '@/components/layout/kept-pages'
import { Sidebar } from '@/components/layout/sidebar'
import { Topbar } from '@/components/layout/topbar'
import { EmptyState } from '@/components/patterns/empty-state'
import { Button } from '@/components/ui/button'
import { InfoNote } from '@/components/ui/info-note'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { ActivityProvider } from '@/features/activity/activity'
import { AnalyticsPage } from '@/features/analytics/analytics-page'
import { ContentStudio, WorkspaceForm, type DraftStart } from '@/features/content-studio/content-studio'
import { EditorialCalendar } from '@/features/editorial/editorial-calendar'
import { EditorialReviewDialog } from '@/features/editorial/review-dialog'
import { OverviewPage } from '@/features/overview/overview-page'
import { BrandPanel } from '@/features/research/brand-panel'
import { CompetitorPanel } from '@/features/research/competitor-panel'
import { ReelsPanel } from '@/features/research/reels-panel'
import { ResearchPage } from '@/features/research/research-page'
import { ProfileSetup } from '@/features/profile/profile-setup'
import { UnlockScreen } from '@/features/profile/unlock-screen'
import { SettingsPage, type SettingsSectionId } from '@/features/settings/settings-page'
import { StartPath } from '@/features/start/start-path'
import { CompareNiches } from '@/features/strategy/compare-niches'
import { StrategyPage } from '@/features/strategy/strategy-page'
import { useTheme, type Theme } from '@/hooks/use-theme'
import { useI18n } from '@/i18n'
import { modules, type ModuleId } from '@/modules'
import type { PlanSlot } from '../../shared/plan'
import type { LocalProfile } from '../../shared/profile'
import type { StartStep } from '../../shared/start-path'
import type { StudioWorkspace } from '../../shared/studio'

const activeWorkspaceKey = 'socialith.workspace'
/** Modules with one page per workspace. Research separates its workspaces itself, below its tabs. */
const workspaceModules: ReadonlySet<ModuleId> = new Set(['contentStudio', 'strategy', 'publishing', 'analytics'])
const strategySections = ['brief', 'plan', 'compare'] as const
type StrategySection = typeof strategySections[number]
/** The product name belongs to the local profile, so its tab works without a workspace. */
const researchSections = ['ideas', 'competitors', 'reels', 'brand'] as const
type ResearchSection = typeof researchSections[number]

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
      {profileError ? (
        <div className="flex items-center gap-3 text-sm text-text-secondary">
          <p role="alert">{m.profile.loadError}</p>
          <Button variant="secondary" onClick={() => { setProfileError(false); setProfileAttempt((value) => value + 1) }}>
            {m.profile.retry}
          </Button>
        </div>
      ) : <Skeleton label={m.profile.loading} className="w-full max-w-sm" />}
    </main>
  )
}

/** The title of a module with its explanation, and the buttons of its sections. */
function SectionHeader<Section extends string>({ title, note, label, sections, names, active, onChange }: {
  title: string; note: string; label: string; sections: readonly Section[]; names: Record<Section, string>; active: Section; onChange: (section: Section) => void
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        <h1 className="text-page-title">{title}</h1>
        <InfoNote about={title}><p>{note}</p></InfoNote>
      </div>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1">
        {sections.map((section) => (
          <Button key={section} variant={active === section ? 'secondary' : 'ghost'} aria-pressed={active === section} onClick={() => onChange(section)}>
            {names[section]}
          </Button>
        ))}
      </div>
    </header>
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
  const opened = useRef(false)
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>('profile')
  const [workspaces, setWorkspaces] = useState<StudioWorkspace[] | null>(null)
  const [workspaceError, setWorkspaceError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [reviewDraftId, setReviewDraftId] = useState<string>()
  const [recordReviewId, setRecordReviewId] = useState<string>()
  const [strategySection, setStrategySection] = useState<StrategySection>('brief')
  const [researchSection, setResearchSection] = useState<ResearchSection>('ideas')
  /** The month to return to after taking a slot to Content Studio. */
  const [planAt, setPlanAt] = useState<number>()
  const [calendarAt, setCalendarAt] = useState<number>()
  const [draftStart, setDraftStart] = useState<{ workspaceId: string; start: DraftStart }>()
  /** Changes when a page saves something that can complete a step of the start path. */
  const [progress, setProgress] = useState(0)
  const [calendarRefresh, setCalendarRefresh] = useState(0)
  const [selectedId, setSelectedId] = useState(() => localStorage.getItem(activeWorkspaceKey) ?? '')
  const workspace = workspaces?.find(({ id }) => id === selectedId) ?? workspaces?.[0]
  const workspaceId = workspace?.id ?? ''
  const canCompare = (workspaces?.length ?? 0) > 1
  const shownStrategy = strategySection === 'compare' && !canCompare ? 'brief' : strategySection

  useEffect(() => {
    let active = true
    void window.socialith.listStudioWorkspaces().then((items) => {
      if (active) setWorkspaces(items)
    }).catch(() => { if (active) setWorkspaceError(true) })
    return () => { active = false }
  }, [attempt])

  // A new module or section starts at the top. The button that led there can be gone: the page then takes its focus.
  useEffect(() => {
    main.current?.scrollTo(0, 0)
    if (opened.current && document.activeElement === document.body) main.current?.focus({ preventScroll: true })
    opened.current = true
  }, [active, settingsSection, strategySection, researchSection])

  function navigate(module: ModuleId, section?: SettingsSectionId): void {
    if (module === active) { if (section) setSettingsSection(section); return }
    if (section) setSettingsSection(section)
    setDraftStart(undefined)
    setRecordReviewId(undefined)
    setCalendarAt(undefined)
    setActive(module)
  }

  /** `at` is in the month to show. */
  function openStrategy(section: StrategySection, at?: number): void {
    setStrategySection(section)
    setPlanAt(at)
    navigate('strategy')
  }

  function openResearch(section: ResearchSection): void {
    setResearchSection(section)
    navigate('research')
  }

  const progressed = (): void => setProgress((value) => value + 1)

  function openStep(workspaceId: string, step: StartStep, slot?: PlanSlot): void {
    if (step === 'ideas') openResearch('ideas')
    else if (step === 'post' && slot) takeToStudio(workspaceId, slot)
    else openStrategy(step === 'strategy' ? 'brief' : 'plan')
  }

  function openDraft(workspaceId: string, start: DraftStart): void {
    setDraftStart({ workspaceId, start })
    setActive('contentStudio')
  }

  function closeReview(): void {
    setReviewDraftId(undefined)
    setCalendarRefresh((value) => value + 1)
  }

  function takeToStudio(workspaceId: string, slot: PlanSlot): void {
    setPlanAt(slot.planned.at)
    openDraft(workspaceId, slot.draftId ? { draftId: slot.draftId } : { idea: slot.idea ?? undefined, slot })
  }

  function selectWorkspace(id: string): void {
    localStorage.setItem(activeWorkspaceKey, id)
    setSelectedId(id)
    setDraftStart(undefined)
    setRecordReviewId(undefined)
    setPlanAt(undefined)
  }

  /** Keeps the active workspace selected by id. As a mere first in the list, a rename could move another one into its place. */
  function changeWorkspaces(items: StudioWorkspace[]): void {
    setWorkspaces(items)
    // A renamed or removed account takes back the approvals that name it.
    setCalendarRefresh((value) => value + 1)
    const next = items.find(({ id }) => id === workspaceId) ?? items[0]
    if (next?.id !== selectedId) selectWorkspace(next?.id ?? '')
  }

  function switchWorkspace(id: string): void {
    if (id === workspaceId) return
    selectWorkspace(id)
    setActive('overview')
  }

  async function createWorkspace(name: string): Promise<void> {
    const saved = await window.socialith.createStudioWorkspace(name)
    setWorkspaces((items) => [...(items ?? []).filter(({ id }) => id !== saved.id), saved])
    selectWorkspace(saved.id)
  }

  const workspaceLoading = workspaceError ? (
    <p role="alert">{m.studio.errors.operationFailed}
      <button className="ml-2 underline" type="button" onClick={() => { setWorkspaceError(false); setAttempt(attempt + 1) }}>
        {m.studio.retry}
      </button>
    </p>
  ) : <Skeleton label={m.studio.loading} />

  const firstWorkspace = (
    <div className="space-y-4">
      <p className="text-text-secondary">{m.studio.noWorkspace}</p>
      <WorkspaceForm onCreate={createWorkspace} />
    </div>
  )

  const startPath = (id: string, here?: StartStep): ReactNode => workspaces?.some((item) => item.id === id) && (
    <StartPath workspaceId={id} refresh={progress + calendarRefresh} here={here} onOpen={(step, slot) => openStep(id, step, slot)} />
  )

  /** A kept page belongs to the workspace it was opened in, which is not always the active one. */
  function renderPage(id: string): ReactNode {
    const [module, pageWorkspaceId = workspaceId] = id.split(':') as [ModuleId, string?]
    const workspace = workspaces?.find((item) => item.id === pageWorkspaceId)
    const withoutWorkspace = (
      <section className="space-y-4">
        <h1 className="text-page-title">{m.nav[module]}</h1>
        {workspaces ? firstWorkspace : workspaceLoading}
      </section>
    )
    if (module === 'overview') return (
      <OverviewPage workspace={workspace} workspacesLoading={!workspaces && workspaceLoading} refresh={calendarRefresh} startPath={startPath(workspaceId)}
        onCreateWorkspace={createWorkspace}
        onNavigate={navigate} onOpenAccounts={() => navigate('settings', 'workspaces')} onReview={setReviewDraftId}
        onEdit={(draftId) => openDraft(workspaceId, { draftId })} onOpenPlan={(at) => openStrategy('plan', at)}
        onOpenCalendar={(at) => { setCalendarAt(at); setActive('publishing') }} />
    )
    if (module === 'settings') return (
      <SettingsPage section={settingsSection} onSectionChange={setSettingsSection}
        profile={profile} onProfileChange={onProfileChange} workspaces={workspaces} workspacesLoading={workspaceLoading}
        onCreateWorkspace={createWorkspace} onWorkspacesChange={changeWorkspaces} workspaceId={workspaceId} />
    )
    if (module === 'contentStudio') return workspaces ? (
      <ContentStudio workspaceId={pageWorkspaceId} workspaceName={workspace?.name ?? ''} refresh={calendarRefresh} onCreate={createWorkspace}
        onReview={setReviewDraftId} initialStart={draftStart?.workspaceId === pageWorkspaceId ? draftStart.start : undefined} />
    ) : workspaceLoading
    if (module === 'research') return (
      <div className="space-y-5">
        <SectionHeader title={m.nav.research} note={m.research.about} label={m.research.section} sections={researchSections} names={m.research.sections}
          active={researchSection} onChange={setResearchSection} />
        {researchSection === 'ideas' && startPath(workspaceId, 'ideas')}
        <KeptPages active={researchSection === 'brand' ? 'brand' : `${researchSection}:${workspaceId}`} render={renderResearch} />
      </div>
    )
    if (module === 'strategy') return workspace ? (
      <div className="space-y-5">
        <SectionHeader title={m.nav.strategy} note={m.strategy.intro} label={m.strategy.section} names={m.strategy.sections}
          sections={strategySections.filter((section) => section !== 'compare' || canCompare)} active={shownStrategy} onChange={setStrategySection} />
        {shownStrategy !== 'compare' && startPath(pageWorkspaceId, shownStrategy === 'brief' ? 'strategy' : 'plan')}
        <KeptPages active={shownStrategy} render={(section) => section === 'plan' ? (
          <EditorialCalendar workspace={workspace} refresh={calendarRefresh} initialAt={planAt} onReview={setReviewDraftId} planning={{
            onStudio: (slot) => takeToStudio(pageWorkspaceId, slot), onOpenBrief: () => setStrategySection('brief'), onChanged: progressed
          }} />
        ) : section === 'compare' ? <CompareNiches workspaces={workspaces ?? []} workspaceId={pageWorkspaceId} onDecided={progressed} />
          : <StrategyPage workspace={workspace} onSaved={progressed} onOpenIdeas={() => openResearch('ideas')}
            onOpenSettings={(section) => navigate('settings', section)} />} />
      </div>
    ) : withoutWorkspace
    if (module === 'publishing') return workspace ? (
      <EditorialCalendar workspace={workspace} refresh={calendarRefresh} initialAt={calendarAt} onReview={setReviewDraftId} publishing={{
        onRecord: (reviewId) => { setRecordReviewId(reviewId); setActive('analytics') }, onOpenPlan: () => openStrategy('plan')
      }} />
    ) : withoutWorkspace
    if (module === 'analytics') return workspace ? (
      <AnalyticsPage workspace={workspace} initialReviewId={recordReviewId}
        onOpenPublishing={() => navigate('publishing')} onOpenAccounts={() => navigate('settings', 'workspaces')} />
    ) : withoutWorkspace
    return (
      <EmptyState
        icon={modules.find((item) => item.id === module)!.icon}
        title={m.empty.title(m.nav[module])}
        body={m.empty.body}
        action={m.empty.back}
        onAction={() => navigate('overview')}
      />
    )
  }

  /** The id is a tab with its workspace, or 'brand', which belongs to no workspace. */
  function renderResearch(id: string): ReactNode {
    const [section, pageWorkspaceId = ''] = id.split(':') as [ResearchSection, string?]
    const onOpenAgent = (): void => navigate('settings', 'ai')
    if (section === 'brand') return <BrandPanel onOpenAgent={onOpenAgent} />
    if (!workspaces) return workspaceLoading
    if (!workspaces.some((item) => item.id === pageWorkspaceId)) return firstWorkspace
    if (section === 'reels') return <ReelsPanel workspaceId={pageWorkspaceId} onOpenIdeas={() => setResearchSection('ideas')} />
    return section === 'competitors' ? <CompetitorPanel workspaceId={pageWorkspaceId} onOpenAgent={onOpenAgent} onOpenStrategy={() => openStrategy('brief')} /> : (
      <ResearchPage workspaceId={pageWorkspaceId} onOpenAgent={onOpenAgent} onOpenStrategy={() => openStrategy('brief')} onChanged={progressed}
        onCreateDraft={(idea) => openDraft(pageWorkspaceId, { idea })} />
    )
  }

  return (
    <ActivityProvider workspaceId={workspaceId || null}>
      <div className="grid h-dvh grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
        <Sidebar active={active} onNavigate={navigate} workspaces={workspaces ?? []}
          workspaceId={workspaceId} onWorkspaceChange={switchWorkspace} />
        <div className="flex min-h-0 flex-col">
          <Topbar workspaceName={workspace?.name ?? ''} workspaces={workspaces ?? []} pageTitle={m.nav[active]} theme={theme}
            onToggleTheme={onToggleTheme} profileName={profile.displayName} onOpenProfile={() => navigate('settings', 'profile')} />
          {Boolean(workspaces?.length) && (
            <div className="border-b px-4 py-2 xl:hidden">
              <NativeSelect className="max-w-full" aria-label={m.studio.workspace} value={workspaceId}
                onChange={(event) => switchWorkspace(event.target.value)}>
                {workspaces?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </NativeSelect>
            </div>
          )}
          <main ref={main} tabIndex={-1} className="relative min-h-0 flex-1 overflow-y-auto px-4 py-8 outline-none md:px-8">
            {/* Pages size themselves on this box, not on the window: the sidebar takes 56 to 240px of it. */}
            {/* Settings has its own menu, which stays at the left edge: there only the section beside it has the limit. */}
            <div className={active === 'settings' ? '@container' : '@container page-width'}>
              <KeptPages active={workspaceModules.has(active) ? `${active}:${workspaceId}` : active} render={renderPage} />
            </div>
          </main>
        </div>
        {workspace && reviewDraftId && <EditorialReviewDialog key={reviewDraftId} workspace={workspace} draftId={reviewDraftId}
          onClose={closeReview} onEdit={() => { closeReview(); openDraft(workspaceId, { draftId: reviewDraftId }) }} />}
      </div>
    </ActivityProvider>
  )
}
