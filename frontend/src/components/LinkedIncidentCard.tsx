import { MapPin, Users } from 'lucide-react'
import { useLanguage } from '../contexts/LanguageContext'
import type { LinkedIncidentSummary } from '../services/grievanceService'

interface LinkedIncidentCardProps {
  incident: LinkedIncidentSummary
}

export function LinkedIncidentCard({ incident }: LinkedIncidentCardProps) {
  const { t } = useLanguage()
  const area = incident.taluka ? `${incident.taluka}, ${incident.district}` : incident.district

  return (
    <div
      className="p-4 flex flex-col gap-2"
      style={{
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-hairline)',
        borderRadius: 'var(--radius-sm)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
          {t('nearby.linkedCardTitle')} · {incident.cluster_id}
        </span>
        <span
          className="type-body-xs px-2.5 py-0.5"
          style={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
            borderRadius: 'var(--radius-full)',
            color: 'var(--color-ink)',
            fontWeight: 600,
          }}
        >
          {incident.status}
        </span>
      </div>
      <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)' }}>
        {incident.progress_summary}
      </p>
      <div className="flex flex-wrap items-center gap-4 type-body-xs" style={{ color: 'var(--color-muted)' }}>
        <span className="inline-flex items-center gap-1">
          <MapPin size={13} strokeWidth={1.75} aria-hidden="true" />
          {area}
        </span>
        <span className="inline-flex items-center gap-1">
          <Users size={13} strokeWidth={1.75} aria-hidden="true" />
          {t('nearby.affectedReports')}: {incident.affected_grievances_count}
        </span>
      </div>
    </div>
  )
}
