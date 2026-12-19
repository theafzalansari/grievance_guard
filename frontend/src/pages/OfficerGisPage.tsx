import { GisPlaceholderPanel } from '../components/GisPlaceholderPanel'
import { useLanguage } from '../contexts/LanguageContext'

export function OfficerGisPage() {
  const { t } = useLanguage()

  return (
    <GisPlaceholderPanel
      title={t('gis.officerTitle')}
      subtitle={t('gis.officerSubtitle')}
      scopeNote="Scope: Officer global jurisdiction · Future integration: incident clusters, taluka statistics, hotspot heatmaps."
    />
  )
}
