import { GisHotspotDashboard } from '../../components/GisHotspotDashboard'
import { useLanguage } from '../../contexts/LanguageContext'

export function AdminIncidentMapPage() {
  const { t } = useLanguage()

  return (
    <GisHotspotDashboard
      scope="officer"
      title={t('adminNav.incidentMap')}
      subtitle={t('gis.officerSubtitle')}
    />
  )
}
