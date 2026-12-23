import { AlertCircle, CheckCircle2, Clock, Search } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, Card } from '../../components'
import { CitizenResolutionPanel } from '../../components/CitizenResolutionPanel'
import { LinkedIncidentCard } from '../../components/LinkedIncidentCard'
import { useLanguage } from '../../contexts/LanguageContext'
import { formatStatusLabel } from '../../i18n/formatters'
import {
  fetchCitizenGrievanceDetail,
  type CitizenGrievanceSummary,
} from '../../services/roleWorkspaceService'

export function CitizenTrackPage() {
  const [searchParams] = useSearchParams()
  const { t } = useLanguage()
  const initialId = searchParams.get('id') || ''
  const [trackingId, setTrackingId] = useState(initialId)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [record, setRecord] = useState<CitizenGrievanceSummary | null>(null)

  const performLookup = useCallback(async (idValue: string) => {
    const trimmed = idValue.trim()
    if (!trimmed) {
      setError('Please enter your grievance tracking ID.')
      return
    }
    setLoading(true)
    setError(null)
    setRecord(null)
    try {
      const res = await fetchCitizenGrievanceDetail(trimmed)
      setRecord(res)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to find that grievance.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (initialId.trim()) {
      void performLookup(initialId)
    }
  }, [initialId, performLookup])

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault()
    await performLookup(trackingId)
  }

  return (
    <div className="flex flex-col gap-6">
      <Card surface="canvas">
        <h2 className="type-heading-sm m-0 mb-2">Track Your Submitted Grievance</h2>
        <p className="type-body-xs m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
          Enter your tracking ID (e.g. GG-2026-000001) to view live progress and SLA updates.
        </p>
        <form onSubmit={handleLookup} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex flex-1 flex-col gap-1.5">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              Grievance Tracking ID
            </span>
            <input
              type="text"
              value={trackingId}
              onChange={(e) => setTrackingId(e.target.value)}
              placeholder="GG-2026-000001"
              className="px-3.5 type-body-md"
              style={{
                minHeight: 'var(--target-min-height)',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-canvas)',
                color: 'var(--color-ink)',
              }}
            />
          </label>
          <Button type="submit" variant="primary" disabled={loading}>
            <Search size={16} strokeWidth={1.75} aria-hidden="true" />
            {loading ? 'Checking…' : 'Track Status'}
          </Button>
        </form>
      </Card>

      {error && (
        <Card surface="canvas">
          <div className="flex items-center gap-2 type-body-sm" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
            <AlertCircle size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>{error}</span>
          </div>
        </Card>
      )}

      {record && (
        <Card surface="canvas">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                {record.grievance_id}
              </p>
              <h3 className="type-heading-sm m-0 mt-0.5">{record.title}</h3>
            </div>
            <span
              className="inline-flex items-center gap-1.5 type-body-xs px-3 py-1"
              style={{
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                color: 'var(--color-ink)',
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={14} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
              {formatStatusLabel(record.status, t)}
            </span>
          </div>
          <p className="type-body-sm m-0 mb-3" style={{ color: 'var(--color-muted)' }}>
            Department: {record.assigned_department ?? 'Pending assignment'}
          </p>
          {record.sla && (
            <p className="type-body-xs m-0 mb-4 inline-flex items-center gap-1.5" style={{ color: 'var(--color-ink)' }}>
              <Clock size={14} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
              SLA: <strong>{record.sla.sla_status}</strong>
              {record.sla.due_date ? ` · Due ${new Date(record.sla.due_date).toLocaleDateString()}` : ''}
            </p>
          )}

          {record.linked_incident && (
            <div className="mb-4">
              <LinkedIncidentCard incident={record.linked_incident} />
            </div>
          )}

          <CitizenResolutionPanel
            grievance={record}
            onUpdated={(updated) =>
              setRecord((prev) => (prev ? { ...prev, ...updated } : prev))
            }
          />
        </Card>
      )}
    </div>
  )
}
