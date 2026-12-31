import { GisHotspotDashboard } from '../../components/GisHotspotDashboard'
import { useLanguage } from '../../contexts/LanguageContext'

export function DepartmentGisPage() {
  const { t } = useLanguage()

  return (
    <GisHotspotDashboard
      scope="department"
      title={t('gis.departmentTitle')}
      subtitle={t('gis.departmentSubtitle')}
    />
  )
}
