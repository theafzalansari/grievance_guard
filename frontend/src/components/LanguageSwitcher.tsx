import { Globe } from 'lucide-react'
import { useLanguage } from '../contexts/LanguageContext'
import { UI_LANGUAGES, type UiLanguage } from '../i18n/translations'

export function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage()

  return (
    <label
      className="inline-flex items-center gap-1.5 px-2.5"
      style={{
        minHeight: '36px',
        borderRadius: 'var(--radius-full)',
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-hairline)',
        color: 'var(--color-ink)',
      }}
    >
      <Globe size={14} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
      <select
        aria-label="Website language"
        value={language}
        onChange={(e) => setLanguage(e.target.value as UiLanguage)}
        className="type-body-xs cursor-pointer bg-transparent border-0 outline-none"
        style={{ color: 'var(--color-ink)', fontWeight: 600 }}
      >
        {UI_LANGUAGES.map((item) => (
          <option key={item.code} value={item.code}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  )
}
