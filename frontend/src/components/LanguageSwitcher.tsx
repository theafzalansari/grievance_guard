import { ThemedSelect } from './ThemedSelect'
import { Globe } from 'lucide-react'
import { useLanguage } from '../contexts/LanguageContext'
import { UI_LANGUAGES, type UiLanguage } from '../i18n/translations'

export interface LanguageSwitcherProps {
  surface?: 'dark' | 'light'
}

export function LanguageSwitcher({ surface }: LanguageSwitcherProps) {
  const { language, setLanguage } = useLanguage()

  const ink = 'var(--color-ink)'

  return (
    <label
      className="gg-language inline-flex items-center gap-1.5 px-2.5 rounded-full transition-colors"
      style={{
        minHeight: '38px',
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-hairline-strong)',
        color: ink,
      }}
    >
      <Globe size={14} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-muted)' }} />
      <ThemedSelect
        aria-label="Website language"
        value={language}
        onChange={(e) => setLanguage(e.target.value as UiLanguage)}
        className="type-body-xs"
        style={{
          minHeight: '28px',
          minWidth: '5.75rem',
          color: ink,
          fontWeight: 500,
          backgroundColor: 'transparent',
          borderColor: 'transparent',
          padding: surface ? '2px 4px' : '3px 4px',
        }}
      >
        {UI_LANGUAGES.map((item) => (
          <option
            key={item.code}
            value={item.code}
            style={{
              backgroundColor: 'var(--color-surface)',
              color: ink,
            }}
          >
            {item.label}
          </option>
        ))}
      </ThemedSelect>
    </label>
  )
}
