import { useLayoutEffect, useState } from 'react'

export type Theme = 'dark' | 'light'

const storageKey = 'socialith.theme'

/** Dark by default (brand guide §12); an explicit user choice is persisted. */
export function useTheme(): { theme: Theme; toggleTheme: () => void } {
  const [theme, setTheme] = useState<Theme>(() =>
    localStorage.getItem(storageKey) === 'light' ? 'light' : 'dark'
  )

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const toggleTheme = (): void => {
    const next = theme === 'dark' ? 'light' : 'dark'
    localStorage.setItem(storageKey, next)
    setTheme(next)
  }

  return { theme, toggleTheme }
}
