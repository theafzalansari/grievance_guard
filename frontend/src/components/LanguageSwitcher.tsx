import { ThemedSelect } from './ThemedSelect'
import { Globe } from 'lucide-react'
import { useLanguage } from '../contexts/LanguageContext'
import { UI_LANGUAGES, type UiLanguage } from '../i18n/translations'

export interface LanguageSwitcherProps {
  surface?: 'dark' | 'light'
}

export function LanguageSwitcher({ surface }: LanguageSwitcherProps) {
  const { language, setLanguage } = useLanguage()

  const isLight = surface === 'light'
  const isDark = surface === 'dark'

  const bg = isLight
    ? 'rgba(18, 61, 43, 0.08)'
    : isDark
      ? 'rgba(255, 255, 255, 0.08)'
      : 'var(--color-canvas)'
  const border = isLight
    ? '1px solid rgba(18, 61, 43, 0.20)'
    : isDark
      ? '1px solid rgba(255, 255, 255, 0.16)'
      : '1px solid var(--color-hairline)'
  const ink = isLight ? '#080D0A' : isDark ? '#FFFFFF' : 'var(--color-ink)'
  const muted = isLight ? '#24382D' : isDark ? '#DCE7E0' : 'var(--color-muted)'

  return (
    <label
      className="inline-flex items-center gap-1.5 px-2.5 rounded-full transition-colors"
      style={{
        minHeight: '34px',
        backgroundColor: bg,
        border,
        color: ink,
      }}
    >
      <Globe size={14} strokeWidth={1.75} aria-hidden="true" style={{ color: muted }} />
      <ThemedSelect
        aria-label="Website language"
        value={language}
        onChange={(e) => setLanguage(e.target.value as UiLanguage)}
        className="type-body-xs"
        style={{
          minHeight: '28px',
          minWidth: '6.5rem',
          color: ink,
          fontWeight: 500,
          ...(surface
            ? {
                backgroundColor: 'transparent',
                borderColor: 'transparent',
                padding: '2px 4px',
              }
            : {}),
        }}
      >
        {UI_LANGUAGES.map((item) => (
          <option
            key={item.code}
            value={item.code}
            style={{
              backgroundColor: isLight ? '#FFFFFF' : '#141615',
              color: isLight ? '#080D0A' : '#FFFFFF',
            }}
          >
            {item.label}
          </option>
        ))}
      </ThemedSelect>
    </label>
  )
}
