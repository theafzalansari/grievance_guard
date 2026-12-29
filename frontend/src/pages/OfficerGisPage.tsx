import { RecurrenceReview } from '../components/RecurrenceReview'
import { GisHotspotDashboard } from '../components/GisHotspotDashboard'
import { useLanguage } from '../contexts/LanguageContext'

export function OfficerGisPage() {
  const { t } = useLanguage()

  return (
    <><GisHotspotDashboard
      scope="officer"
      title={t('gis.officerTitle')}
      subtitle={t('gis.officerSubtitle')}
    /><RecurrenceReview /></>
  )
}
