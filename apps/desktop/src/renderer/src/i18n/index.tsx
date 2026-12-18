import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import { en, type Messages } from './en'
import { it } from './it'

export type Locale = 'en' | 'it'

const catalogs: Record<Locale, Messages> = { en, it }
/** BCP 47 tags for Intl number and date formatting. */
export const intlLocale: Record<Locale, string> = { en: 'en-US', it: 'it-IT' }

const storageKey = 'socialith.locale'

type I18n = { locale: Locale; setLocale: (locale: Locale) => void; m: Messages }

const I18nContext = createContext<I18n | null>(null)

function initialLocale(): Locale {
  const stored = localStorage.getItem(storageKey)
  if (stored === 'en' || stored === 'it') return stored
  return navigator.language.toLowerCase().startsWith('it') ? 'it' : 'en'
}

export function I18nProvider({ children }: { children: ReactNode }): ReactNode {
  const [locale, setLocaleState] = useState<Locale>(initialLocale)

  useLayoutEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  const setLocale = (next: Locale): void => {
    localStorage.setItem(storageKey, next)
    setLocaleState(next)
  }

  return (
    <I18nContext.Provider value={{ locale, setLocale, m: catalogs[locale] }}>
      {children}
    </I18nContext.Provider>
  )
}

export function useI18n(): I18n {
  const context = useContext(I18nContext)
  if (!context) throw new Error('useI18n must be used inside <I18nProvider>')
  return context
}
