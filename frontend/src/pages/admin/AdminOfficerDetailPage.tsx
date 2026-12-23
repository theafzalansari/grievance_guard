import { Activity, AlertTriangle, ArrowLeft, CheckCircle2, Clock, FileText } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Card, KpiCard, NumberTicker } from '../../components'
import { fetchAdminOfficerDetail, type AdminOfficerDetailResponse } from '../../services/adminOpsService'

export function AdminOfficerDetailPage() {
  const { userId = '' } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState<AdminOfficerDetailResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchAdminOfficerDetail(userId, controller.signal)
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load officer profile')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [userId])

  if (loading) return <Card><p className="type-body-sm m-0">Loading officer profile…</p></Card>
  if (error || !data) return <Card><p className="type-body-sm m-0" style={{ color: 'var(--color-primary)' }}>{error || 'Not found'}</p></Card>

  const o = data.officer
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <Button variant="secondary" onClick={() => navigate('/app/admin/officers')}>
          <ArrowLeft size={15} aria-hidden="true" /> Back
        </Button>
        <div>
          <h2 className="type-heading-md m-0">{o.full_name}</h2>
          <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
            {o.email} · {o.role} · {o.department_name || 'Global'} · {o.is_active ? 'Active' : 'Inactive'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <KpiCard label="Assigned" value={<NumberTicker value={o.assigned_grievances} />} caption="Total cases" delta="Load" icon={FileText} />
        <KpiCard label="Pending" value={<NumberTicker value={o.pending} />} caption="Open" delta="Active" icon={Clock} />
        <KpiCard label="Resolved" value={<NumberTicker value={o.resolved} />} caption="Closed" delta="Done" icon={CheckCircle2} />
        <KpiCard label="Overdue" value={<NumberTicker value={o.overdue} />} caption="Breached" delta="Urgent" icon={AlertTriangle} />
        <KpiCard label="Avg Resolution" value={o.avg_resolution_hours != null ? <NumberTicker value={o.avg_resolution_hours} decimals={Number.isInteger(o.avg_resolution_hours) ? 0 : 1} suffix="h" /> : '—'} caption="Mean time" delta="SLA" icon={Activity} />
      </div>

      <Card surface="canvas">
        <h3 className="type-heading-sm m-0 mb-3">Recent Recorded Activity</h3>
        {data.recent_activity.length === 0 ? (
          <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
            Activity information unavailable for this account.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {data.recent_activity.map((ev) => (
              <div key={ev.event_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2" style={{ backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-xs)' }}>
                <div className="type-body-xs">
                  <span style={{ fontWeight: 600 }}>{ev.event_type}</span>
                  {' · '}
                  <span style={{ color: ev.actor_type === 'AI_SYSTEM' ? 'var(--color-primary)' : 'var(--color-ink)' }}>
                    {ev.actor_role || ev.actor_type}
                  </span>
                  {ev.grievance_id ? ` · ${ev.grievance_id}` : ''}
                </div>
                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>{new Date(ev.timestamp).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
