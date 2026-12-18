import { Bell, Languages, Moon, Search, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Theme } from '@/hooks/use-theme'
import { useI18n } from '@/i18n'

const shortcut = navigator.userAgent.includes('Mac') ? '⌘K' : 'Ctrl K'

type TopbarProps = { workspaceName: string; pageTitle: string; theme: Theme; onToggleTheme: () => void }

export function Topbar({ workspaceName, pageTitle, theme, onToggleTheme }: TopbarProps) {
  const { m, locale, setLocale } = useI18n()
  const otherLocale = locale === 'en' ? 'it' : 'en'

  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b px-4 md:px-8">
      <nav aria-label={m.shell.breadcrumb} className="min-w-0">
        <ol className="flex items-center gap-2 text-body">
          <li className="truncate text-text-secondary max-md:hidden">{workspaceName}</li>
          <li aria-hidden className="text-text-muted max-md:hidden">/</li>
          <li aria-current="page" className="truncate font-medium text-text">
            {pageTitle}
          </li>
        </ol>
      </nav>

      {/* ponytail: search is visual only until there is something to search (no command palette yet). */}
      <label className="relative ml-auto hidden w-full max-w-96 items-center md:flex">
        <Search aria-hidden className="pointer-events-none absolute left-3 size-4 text-text-muted" />
        <input
          type="search"
          placeholder={m.shell.search}
          aria-label={m.shell.search}
          className="h-10 w-full rounded-input border border-border-control bg-transparent pr-16 pl-10 text-text placeholder:text-text-muted focus-visible:border-primary"
        />
        <kbd
          aria-hidden
          className="pointer-events-none absolute right-2 rounded-input border px-1.5 font-sans text-caption text-text-muted"
        >
          {shortcut}
        </kbd>
      </label>

      <div className="flex items-center gap-1 max-md:ml-auto">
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
        <Button variant="icon" aria-label={m.shell.notifications}>
          <Bell aria-hidden />
        </Button>
        <span
          role="img"
          aria-label={m.shell.account}
          className="ml-2 grid size-10 place-items-center rounded-full border bg-surface-raised text-label"
        >
          TZ
        </span>
      </div>
    </header>
  )
}
