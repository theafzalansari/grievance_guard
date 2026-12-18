import { MapPin } from 'lucide-react'
import { Card } from '../../components'
import { useLanguage } from '../../contexts/LanguageContext'

export function AdminIncidentMapPage() {
  const { t } = useLanguage()

  return (
    <Card surface="canvas">
      <div className="flex flex-col items-center text-center py-12 px-6 gap-3">
        <MapPin size={32} strokeWidth={1.5} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
        <h2 className="type-heading-md m-0">{t('adminNav.incidentMap')}</h2>
        <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)', maxWidth: '520px' }}>
          {t('adminOps.incidentMapPlaceholder')}
        </p>
      </div>
    </Card>
  )
}
