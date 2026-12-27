import { Bell, Languages, Moon, Search, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ActivityMenu } from '@/features/activity/activity-menu'
import type { Theme } from '@/hooks/use-theme'
import { useI18n } from '@/i18n'
import type { StudioWorkspace } from '../../../../shared/studio'

const shortcut = navigator.userAgent.includes('Mac') ? '⌘K' : 'Ctrl K'

type TopbarProps = {
  workspaceName: string
  workspaces: readonly StudioWorkspace[]
  pageTitle: string
  theme: Theme
  onToggleTheme: () => void
  profileName: string
  onOpenProfile: () => void
}

/** Up to two initials from the first and last word of the display name. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/)
  const letters = [words[0] ?? '', words.length > 1 ? (words.at(-1) ?? '') : ''].map((word) => Array.from(word)[0] ?? '')
  return letters.join('').toLocaleUpperCase()
}

export function Topbar({ workspaceName, workspaces, pageTitle, theme, onToggleTheme, profileName, onOpenProfile }: TopbarProps) {
  const { m, locale, setLocale } = useI18n()
  const otherLocale = locale === 'en' ? 'it' : 'en'

  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b px-4 md:px-8">
      <nav aria-label={m.shell.breadcrumb} className="min-w-0">
        <ol className="flex items-center gap-2 text-body">
          {workspaceName && <>
            <li className="truncate text-text-secondary max-md:hidden">{workspaceName}</li>
            <li aria-hidden className="text-text-muted max-md:hidden">/</li>
          </>}
          <li aria-current="page" className="truncate font-medium text-text md:shrink-0">
            {pageTitle}
          </li>
        </ol>
      </nav>

      {/* ponytail: search is visual only until there is something to search (no command palette yet). */}
      <label className="relative ml-auto hidden w-full max-w-96 min-w-48 shrink-[999] items-center md:flex">
        <Search aria-hidden className="pointer-events-none absolute left-3 size-4 text-text-muted" />
        <Input type="search" placeholder={m.shell.search} aria-label={m.shell.search} className="pr-16 pl-10" />
        <kbd
          aria-hidden
          className="pointer-events-none absolute right-2 rounded-input border px-1.5 font-sans text-caption text-text-muted"
        >
          {shortcut}
        </kbd>
      </label>

      <div className="flex items-center gap-1 max-md:ml-auto">
        <ActivityMenu workspaces={workspaces} />
        <Button
          variant="icon"
          aria-label={theme === 'dark' ? m.shell.switchToLight : m.shell.switchToDark}
          onClick={onToggleTheme}
        >
          {theme === 'dark' ? <Sun aria-hidden /> : <Moon aria-hidden />}
        </Button>
        <Button variant="icon" lang={otherLocale} aria-label={m.shell.switchLanguage} onClick={() => setLocale(otherLocale)}>
          <Languages aria-hidden />
        </Button>
        {/* ponytail: does nothing yet, so it gives its place to the title on narrow windows. */}
        <Button variant="icon" aria-label={m.shell.notifications} className="max-md:hidden">
          <Bell aria-hidden />
        </Button>
        <Button
          variant="icon"
          aria-label={`${m.profile.title}: ${profileName}`}
          className="ml-2 rounded-full border bg-surface-raised text-label"
          onClick={onOpenProfile}
        >
          {initials(profileName)}
        </Button>
      </div>
    </header>
  )
}
