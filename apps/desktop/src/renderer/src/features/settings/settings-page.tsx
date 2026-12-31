import type { ReactNode } from 'react'
import { Bot, BriefcaseBusiness, Plug, Puzzle, ScrollText, UserRound, type LucideIcon } from 'lucide-react'
import { KeptPages } from '@/components/layout/kept-pages'
import { AgentPage } from '@/features/agent/agent-page'
import { ProfileSection } from '@/features/profile/profile-section'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { LocalProfile } from '../../../../shared/profile'
import type { StudioWorkspace } from '../../../../shared/studio'
import { LogsPage } from './logs-page'
import { McpSettingsPage } from './mcp-settings'
import { SkillsPage } from './skills-page'
import { WorkspacesPage } from './workspaces-page'

type SectionProps = {
  profile: LocalProfile
  onProfileChange: (profile: LocalProfile) => void
  /** Null until loaded; `workspacesLoading` is shown meanwhile. */
  workspaces: StudioWorkspace[] | null
  workspacesLoading: ReactNode
  onCreateWorkspace: (name: string) => Promise<void>
  onWorkspacesChange: (items: StudioWorkspace[]) => void
  /** Empty before the first workspace exists. */
  workspaceId: string
  onOpenAi: () => void
}

/** Settings categories. The id doubles as the `settings` message key; add a category here only. */
export const settingsSections = [
  { id: 'profile', icon: UserRound, render: (p: SectionProps) => <ProfileSection profile={p.profile} onChange={p.onProfileChange} /> },
  { id: 'workspaces', icon: BriefcaseBusiness, render: (p: SectionProps) => <WorkspacesPage workspaces={p.workspaces} workspaceId={p.workspaceId}
    loading={p.workspacesLoading} onCreate={p.onCreateWorkspace} onChange={p.onWorkspacesChange} /> },
  { id: 'ai', icon: Bot, render: (p: SectionProps) => <AgentPage workspaceId={p.workspaceId} /> },
  { id: 'skills', icon: Puzzle, render: () => <SkillsPage /> },
  { id: 'mcp', icon: Plug, render: (p: SectionProps) => <McpSettingsPage onWorkspacesChange={p.onWorkspacesChange} /> },
  { id: 'logs', icon: ScrollText, render: (p: SectionProps) => <LogsPage workspaceId={p.workspaceId} onOpenAi={p.onOpenAi} /> }
] as const satisfies readonly { id: string; icon: LucideIcon; render: (props: SectionProps) => ReactNode }[]

export type SettingsSectionId = (typeof settingsSections)[number]['id']

export function SettingsPage({ section, onSectionChange, ...props }: Omit<SectionProps, 'onOpenAi'> & {
  section: SettingsSectionId
  onSectionChange: (section: SettingsSectionId) => void
}) {
  const { m } = useI18n()
  const current = settingsSections.find(({ id }) => id === section) ?? settingsSections[0]

  return (
    <div className="grid grid-cols-1 gap-6 @3xl:grid-cols-[13rem_minmax(0,1fr)]">
      <nav aria-label={m.settings.label} className="@3xl:sticky @3xl:top-0 @3xl:self-start">
        <ul className="flex flex-wrap gap-1 @3xl:flex-col">
          {settingsSections.map(({ id, icon: Icon }) => (
            <li key={id} className="shrink-0">
              <button type="button" aria-current={id === current.id ? 'page' : undefined} onClick={() => onSectionChange(id)}
                className={cn(
                  'flex h-10 w-full items-center gap-3 rounded-button px-3 text-left text-text-secondary transition-colors duration-(--duration-fast) hover:bg-surface-raised hover:text-text',
                  id === current.id && 'bg-primary-soft font-medium text-text hover:bg-primary-soft [&_svg]:text-primary'
                )}>
                <Icon aria-hidden className="size-5 shrink-0" />
                <span className="whitespace-nowrap">{m.settings[id]}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="page-width min-w-0">
        <KeptPages active={current.id}
          render={(id) => settingsSections.find((item) => item.id === id)!.render({ ...props, onOpenAi: () => onSectionChange('ai') })} />
      </div>
    </div>
  )
}
