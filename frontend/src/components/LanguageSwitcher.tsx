import { ThemedSelect } from './ThemedSelect'
import { Globe } from 'lucide-react'
import { useLanguage } from '../contexts/LanguageContext'
import { UI_LANGUAGES, type UiLanguage } from '../i18n/translations'

export function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage()

  return (
    <label
      className="inline-flex items-center gap-1.5 px-2.5 rounded-lg"
      style={{
        minHeight: '36px',
        backgroundColor: 'var(--color-canvas)',
        border: '1px solid var(--color-hairline)',
        color: 'var(--color-ink)',
      }}
    >
      <Globe size={14} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-muted)' }} />
      <ThemedSelect
        aria-label="Website language"
        value={language}
        onChange={(e) => setLanguage(e.target.value as UiLanguage)}
        className="type-body-xs"
        style={{ minHeight: '28px', color: 'var(--color-ink)', fontWeight: 500 }}
      >
        {UI_LANGUAGES.map((item) => (
          <option
            key={item.code}
            value={item.code}
            style={{
              backgroundColor: 'var(--color-canvas)',
              color: 'var(--color-ink)',
            }}
          >
            {item.label}
          </option>
        ))}
      </ThemedSelect>
    </label>
  )
}
