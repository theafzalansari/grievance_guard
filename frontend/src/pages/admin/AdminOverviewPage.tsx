import { ThemedSelect } from '../../components/ThemedSelect'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, KpiCard, NumberTicker } from '../../components'
import { useLanguage } from '../../contexts/LanguageContext'
import {
  fetchAdminOverview,
  type AdminOverviewResponse,
} from '../../services/adminOpsService'

export function AdminOverviewPage() {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [data, setData] = useState<AdminOverviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deptSort, setDeptSort] = useState<'total_assigned' | 'overdue' | 'resolution_rate'>('overdue')
  const [officerSort, setOfficerSort] = useState<'assigned_grievances' | 'overdue' | 'resolved'>('overdue')
  const [refreshTick, setRefreshTick] = useState(0)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setRefreshTick((n) => n + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchAdminOverview(controller.signal)
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load administrator overview')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [refreshTick])

  const sortedDepartments = useMemo(() => {
    if (!data) return []
    return [...data.departments].sort((a, b) => b[deptSort] - a[deptSort])
  }, [data, deptSort])

  const sortedOfficers = useMemo(() => {
    if (!data) return []
    return [...data.officers].sort((a, b) => b[officerSort] - a[officerSort])
  }, [data, officerSort])

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="type-heading-md m-0">{t('adminOps.overviewTitle')}</h2>
          <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
            {t('adminOps.overviewSubtitle')}
          </p>
        </div>
        <Button variant="secondary" onClick={refresh}>
          <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
          {t('common.refresh')}
        </Button>
      </div>

      {error && (
        <Card surface="canvas">
          <p className="type-body-sm m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
            {error}
          </p>
        </Card>
      )}

      {/* 7 Operational KPI Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        <KpiCard label={t('dashboard.totalGrievances')} value={loading ? '…' : <NumberTicker value={data?.kpis.total_grievances ?? 0} />} caption="All cases" delta="Total" icon={FileText} />
        <KpiCard label={t('adminOps.kpiSubmitted')} value={loading ? '…' : <NumberTicker value={data?.kpis.submitted ?? 0} />} caption="New & triaged" delta="Queue" icon={Clock} />
        <KpiCard label={t('dashboard.inProgress')} value={loading ? '…' : <NumberTicker value={data?.kpis.in_progress ?? 0} />} caption="Under review" delta="Active" icon={Activity} />
        <KpiCard label={t('adminOps.kpiPendingConfirm')} value={loading ? '…' : <NumberTicker value={data?.kpis.pending_citizen_confirmation ?? 0} />} caption="Awaiting citizen" delta="Verify" icon={CheckCircle2} />
        <KpiCard label={t('dashboard.resolved')} value={loading ? '…' : <NumberTicker value={data?.kpis.resolved ?? 0} />} caption="Confirmed / closed" delta="Done" icon={CheckCircle2} />
        <KpiCard label={t('adminOps.kpiEscalated')} value={loading ? '…' : <NumberTicker value={data?.kpis.escalated ?? 0} />} caption="Escalated cases" delta="Alert" icon={ShieldAlert} />
        <KpiCard label={t('adminOps.kpiOverdue')} value={loading ? '…' : <NumberTicker value={data?.kpis.overdue_breached ?? 0} />} caption="SLA breached" delta="Urgent" icon={AlertTriangle} />
      </div>

      {/* Priority Attention */}
      <Card surface="canvas">
        <div className="flex items-center justify-between mb-3">
          <h3 className="type-heading-sm m-0">{t('adminOps.priorityAttention')}</h3>
          <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
            {data ? `${data.priority_attention.length} cases` : ''}
          </span>
        </div>
        {data && data.priority_attention.length === 0 ? (
          <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
            {t('adminOps.noPriorityAttention')}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {data?.priority_attention.slice(0, 8).map((item) => (
              <button
                key={item.grievance_id}
                type="button"
                onClick={() => navigate(`/app/admin/grievances?search=${encodeURIComponent(item.grievance_id)}`)}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-left cursor-pointer"
                style={{
                  borderRadius: 'var(--radius-xs)',
                  backgroundColor: 'var(--color-surface)',
                  border: '1px solid var(--color-hairline)',
                }}
              >
                <div className="min-w-0">
                  <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                    {item.grievance_id} · {item.bucket.replace('_', ' ').toUpperCase()}
                  </p>
                  <p className="type-body-sm m-0 truncate" style={{ color: 'var(--color-ink)', fontWeight: 500 }}>
                    {item.title}
                  </p>
                </div>
                <span className="type-body-xs shrink-0" style={{ color: 'var(--color-muted)' }}>
                  {item.assigned_department || 'Unassigned'}
                </span>
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* Department Performance Table */}
      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4" style={{ borderBottom: '1px solid var(--color-hairline)' }}>
          <h3 className="type-heading-sm m-0">{t('adminOps.departmentPerformance')}</h3>
          <ThemedSelect
            aria-label="Sort Departments"
            value={deptSort}
            onChange={(e) => setDeptSort(e.target.value as typeof deptSort)}
            className="px-3 py-1.5 type-body-xs"
            style={{ borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-canvas)' }}
          >
            <option value="overdue">Sort: Overdue</option>
            <option value="total_assigned">Sort: Total Assigned</option>
            <option value="resolution_rate">Sort: Resolution Rate</option>
          </ThemedSelect>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr style={{ backgroundColor: 'var(--color-surface)', borderBottom: '1px solid var(--color-hairline)' }}>
                <th className="type-body-xs px-6 py-3" style={{ color: 'var(--color-muted)' }}>Department</th>
                <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)' }}>Assigned</th>
                <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)' }}>Pending</th>
                <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)' }}>Resolved</th>
                <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)' }}>Overdue</th>
                <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)' }}>Escalated</th>
                <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)' }}>Rate</th>
                <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)' }}>Avg Resolution</th>
              </tr>
            </thead>
            <tbody>
              {sortedDepartments.map((d) => (
                <tr
                  key={d.department_id}
                  onClick={() => navigate(`/app/admin/departments/${encodeURIComponent(d.department_id)}`)}
                  className="cursor-pointer"
                  style={{ borderBottom: '1px solid var(--color-hairline)' }}
                >
                  <td className="px-6 py-3 type-body-sm" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>{d.department_name}</td>
                  <td className="px-4 py-3 type-body-xs">{d.total_assigned}</td>
                  <td className="px-4 py-3 type-body-xs">{d.pending}</td>
                  <td className="px-4 py-3 type-body-xs">{d.resolved}</td>
                  <td className="px-4 py-3 type-body-xs" style={{ color: d.overdue > 0 ? 'var(--color-primary)' : 'var(--color-ink)', fontWeight: 600 }}>{d.overdue}</td>
                  <td className="px-4 py-3 type-body-xs">{d.escalated}</td>
                  <td className="px-4 py-3 type-body-xs">{d.resolution_rate}%</td>
                  <td className="px-6 py-3 text-right type-body-xs">{d.avg_resolution_hours != null ? `${d.avg_resolution_hours}h` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Officer Performance Table */}
      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4" style={{ borderBottom: '1px solid var(--color-hairline)' }}>
          <h3 className="type-heading-sm m-0">{t('adminOps.officerPerformance')}</h3>
          <ThemedSelect
            aria-label="Sort Officers"
            value={officerSort}
            onChange={(e) => setOfficerSort(e.target.value as typeof officerSort)}
            className="px-3 py-1.5 type-body-xs"
            style={{ borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-canvas)' }}
          >
            <option value="overdue">Sort: Overdue</option>
            <option value="assigned_grievances">Sort: Workload</option>
            <option value="resolved">Sort: Resolved</option>
          </ThemedSelect>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr style={{ backgroundColor: 'var(--color-surface)', borderBottom: '1px solid var(--color-hairline)' }}>
                <th className="type-body-xs px-6 py-3" style={{ color: 'var(--color-muted)' }}>Officer</th>
                <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)' }}>Department</th>
                <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)' }}>Assigned</th>
                <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)' }}>Pending</th>
                <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)' }}>Resolved</th>
                <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)' }}>Overdue</th>
                <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)' }}>Last Activity</th>
              </tr>
            </thead>
            <tbody>
              {sortedOfficers.map((o) => (
                <tr
                  key={o.user_id}
                  onClick={() => navigate(`/app/admin/officers/${encodeURIComponent(o.user_id)}`)}
                  className="cursor-pointer"
                  style={{ borderBottom: '1px solid var(--color-hairline)' }}
                >
                  <td className="px-6 py-3 type-body-sm" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>{o.full_name}</td>
                  <td className="px-4 py-3 type-body-xs">{o.department_name || 'Global / Officer'}</td>
                  <td className="px-4 py-3 type-body-xs">{o.assigned_grievances}</td>
                  <td className="px-4 py-3 type-body-xs">{o.pending}</td>
                  <td className="px-4 py-3 type-body-xs">{o.resolved}</td>
                  <td className="px-4 py-3 type-body-xs">{o.overdue}</td>
                  <td className="px-6 py-3 text-right type-body-xs" style={{ color: 'var(--color-muted)' }}>
                    {o.last_activity_at ? new Date(o.last_activity_at).toLocaleDateString() : 'Unavailable'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Recent Operational Activity */}
      <Card surface="canvas">
        <h3 className="type-heading-sm m-0 mb-3">{t('adminOps.recentActivity')}</h3>
        {data && data.recent_activity.length === 0 ? (
          <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>No recent operational events.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {data?.recent_activity.slice(0, 8).map((ev) => (
              <div key={ev.event_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2" style={{ backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-xs)' }}>
                <div className="type-body-xs">
                  <span style={{ fontWeight: 600, color: 'var(--color-ink)' }}>{ev.event_type}</span>
                  {' · '}
                  <span style={{ color: 'var(--color-primary)' }}>{ev.actor_role || ev.actor_type}</span>
                  {ev.grievance_id ? ` · ${ev.grievance_id}` : ''}
                </div>
                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  {new Date(ev.timestamp).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
