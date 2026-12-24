import { ThemedSelect } from './ThemedSelect'
import { MapPin } from 'lucide-react'
import { Card } from './Card'
import { useLanguage } from '../contexts/LanguageContext'

interface GisPlaceholderPanelProps {
  title: string
  subtitle: string
  scopeNote: string
}

export function GisPlaceholderPanel({ title, subtitle, scopeNote }: GisPlaceholderPanelProps) {
  const { t } = useLanguage()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="type-heading-md m-0">{title}</h2>
        <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
          {subtitle}
        </p>
      </div>

      {/* Disabled Filter Preview */}
      <Card>
        <p className="type-body-xs m-0 mb-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
          {t('gis.filtersUnavailable')}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>{t('gis.areaFilter')}</span>
            <input
              type="text"
              disabled
              placeholder="—"
              aria-label={t('gis.areaFilter')}
              className="px-3 type-body-sm"
              style={{
                minHeight: 'var(--target-min-height)',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-faint)',
              }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>{t('gis.categoryFilter')}</span>
            <ThemedSelect
              disabled
              aria-label={t('gis.categoryFilter')}
              className="px-3 type-body-sm"
              style={{
                minHeight: 'var(--target-min-height)',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-faint)',
              }}
            >
              <option value="">—</option>
            </ThemedSelect>
          </label>
          <label className="flex flex-col gap-1">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>{t('gis.dateRangeFilter')}</span>
            <input
              type="text"
              disabled
              placeholder="—"
              aria-label={t('gis.dateRangeFilter')}
              className="px-3 type-body-sm"
              style={{
                minHeight: 'var(--target-min-height)',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-faint)',
              }}
            />
          </label>
        </div>
      </Card>

      {/* Map Canvas Placeholder */}
      <Card surface="canvas">
        <div
          className="flex flex-col items-center justify-center text-center py-14 px-6 gap-3"
          style={{
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'var(--color-surface)',
            border: '1px dashed var(--color-hairline)',
          }}
        >
          <MapPin size={32} strokeWidth={1.5} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
          <h3 className="type-heading-sm m-0">{t('gis.comingSoonTitle')}</h3>
          <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)', maxWidth: '540px' }}>
            {t('gis.comingSoonBody')}
          </p>
          <p className="type-body-xs m-0" style={{ color: 'var(--color-faint)' }}>
            {scopeNote}
          </p>
        </div>
      </Card>
    </div>
  )
}
