import { GisPlaceholderPanel } from '../../components/GisPlaceholderPanel'
import { useOptionalAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'

export function DepartmentGisPage() {
  const { t } = useLanguage()
  const auth = useOptionalAuth()
  const deptLabel = auth?.user?.department_name || auth?.user?.department_id || 'Assigned Department'

  return (
    <GisPlaceholderPanel
      title={t('gis.departmentTitle')}
      subtitle={t('gis.departmentSubtitle')}
      scopeNote={`Scope: ${deptLabel} only · Cross-department data is excluded by RBAC.`}
    />
  )
}
