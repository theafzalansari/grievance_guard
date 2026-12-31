import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  EN_TRANSLATIONS,
  TRANSLATIONS,
  type TranslationKey,
  type UiLanguage,
} from '../i18n/translations'

const LANGUAGE_STORAGE_KEY = 'gg_ui_language_v1'

interface LanguageContextValue {
  language: UiLanguage
  setLanguage: (lang: UiLanguage) => void
  t: (key: TranslationKey) => string
}

const LanguageContext = createContext<LanguageContextValue | null>(null)

function loadInitialLanguage(): UiLanguage {
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY)
    if (stored === 'en' || stored === 'hi' || stored === 'mr') {
      return stored
    }
    const browserLang = (window.navigator.language || '').toLowerCase()
    if (browserLang.startsWith('hi')) return 'hi'
    if (browserLang.startsWith('mr')) return 'mr'
  } catch {
    // Ignore storage errors
  }
  return 'en'
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<UiLanguage>(() => loadInitialLanguage())

  const setLanguage = useCallback((lang: UiLanguage) => {
    setLanguageState(lang)
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang)
    } catch {
      // Ignore storage errors
    }
  }, [])

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const t = useCallback(
    (key: TranslationKey): string => {
      return TRANSLATIONS[language][key] ?? EN_TRANSLATIONS[key]
    },
    [language],
  )

  const value = useMemo<LanguageContextValue>(
    () => ({ language, setLanguage, t }),
    [language, setLanguage, t],
  )

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext)
  if (ctx) return ctx
  return {
    language: 'en',
    setLanguage: () => {},
    t: (key: TranslationKey) => EN_TRANSLATIONS[key],
  }
}
