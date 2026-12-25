import { Logo } from '@/components/brand/logo'
import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { modules, type ModuleId } from '@/modules'
import type { StudioWorkspace } from '../../../../shared/studio'

type SidebarProps = {
  active: ModuleId
  onNavigate: (module: ModuleId) => void
  workspaceId: string
  workspaces: StudioWorkspace[]
  onWorkspaceChange: (id: string) => void
}

// Brand guide §6 and §10: 240px sidebar from 1200px; below that an icon rail.
// ponytail: no mobile drawer yet; the rail stays usable down to 320px and at 200% zoom.
export function Sidebar({ active, onNavigate, workspaceId, workspaces, onWorkspaceChange }: SidebarProps) {
  const { m } = useI18n()
  const [overview, ...rest] = modules
  const settings = rest.at(-1)!
  const operational = rest.slice(0, -1)
  const workspace = workspaces.find((item) => item.id === workspaceId)

  const item = ({ id, icon: Icon }: (typeof modules)[number]) => {
    const label = m.nav[id]
    const isActive = id === active
    return (
      <li key={id}>
        <button
          type="button"
          data-tooltip={label}
          aria-current={isActive ? 'page' : undefined}
          onClick={() => onNavigate(id)}
          className={cn(
            'flex h-10 w-full items-center gap-3 rounded-button px-3 text-left text-text-secondary transition-colors duration-(--duration-fast) hover:bg-surface-raised hover:text-text max-xl:justify-center',
            isActive && 'bg-primary-soft font-medium text-text hover:bg-primary-soft [&_svg]:text-primary'
          )}
        >
          <Icon aria-hidden className="size-5 shrink-0" />
          <span className="truncate max-xl:sr-only">{label}</span>
        </button>
      </li>
    )
  }

  return (
    <aside className="flex h-full w-14 flex-col gap-4 border-r bg-surface px-2 py-5 md:w-[72px] md:px-3 xl:w-60">
      <div className="flex h-8 items-center px-1 max-xl:justify-center">
        <Logo className="hidden h-7 w-auto xl:block" />
        <Logo symbolOnly className="size-7 xl:hidden" />
      </div>

      {workspace && <NativeSelect
        aria-label={m.shell.workspace}
        value={workspace.id}
        onChange={(event) => onWorkspaceChange(event.target.value)}
        className="max-xl:hidden"
        icon={
          <span className="grid size-5 place-items-center rounded-[4px] bg-primary-soft text-caption font-medium text-primary">
            {workspace.name.charAt(0)}
          </span>
        }
      >
        {workspaces.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </NativeSelect>}

      <nav aria-label={m.nav.label} className="flex min-h-0 flex-1 flex-col">
        <ul className="flex flex-col gap-1">{item(overview)}</ul>
        <p className="mt-5 mb-2 px-3 text-caption text-text-muted max-xl:sr-only">{m.nav.modules}</p>
        <ul className="-m-1 flex flex-col gap-1 overflow-y-auto p-1 max-xl:mt-3 max-xl:border-t max-xl:pt-3">
          {operational.map(item)}
        </ul>
        <ul className="mt-auto flex flex-col gap-1 border-t pt-3">{item(settings)}</ul>
      </nav>
    </aside>
  )
}
