import { ActivityList } from '../../components/ActivityList'
import { RecordIdentity } from '../../components/RecordIdentity'
import { PortalHeader } from '../../components/PortalHeader'
import { ThemedSelect } from '../../components/ThemedSelect'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FileText,
  RefreshCw,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, KpiCard, NumberTicker, StatusBadge } from '../../components'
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

  const metric = (value?: number) => loading ? '…' : value == null ? '—' : <NumberTicker value={value} />

  return (
    <div className="flex flex-col gap-6">
      <PortalHeader eyebrow={t('sidebar.roleAdmin')} title={t('adminOps.overviewTitle')} subtitle={t('adminOps.overviewSubtitle')}>
        <Button variant="secondary" onClick={refresh}>
          <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
          {t('common.refresh')}
        </Button>
      </PortalHeader>

      {error && (
        <Card surface="canvas">
          <p className="gg-state" data-state="error" role="alert">{error} <button type="button" className="ml-2 underline" onClick={refresh}>Retry</button></p>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label={t('dashboard.totalGrievances')} value={metric(data?.kpis.total_grievances)} icon={FileText} />
        <KpiCard label={t('dashboard.inProgress')} value={metric(data?.kpis.in_progress)} tone="amber" icon={Activity} />
        <KpiCard label={t('adminOps.kpiOverdue')} value={metric(data?.kpis.overdue_breached)} tone="red" icon={AlertTriangle} />
        <KpiCard label={t('dashboard.resolved')} value={metric(data?.kpis.resolved)} tone="green" icon={CheckCircle2} />
      </div>
      <dl className="m-0 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[var(--color-muted)]">
        {[
          [t('adminOps.kpiSubmitted'), data?.kpis.submitted],
          [t('adminOps.kpiPendingConfirm'), data?.kpis.pending_citizen_confirmation],
          [t('adminOps.kpiEscalated'), data?.kpis.escalated],
        ].map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt>{label}</dt>
            <dd className="m-0 font-semibold text-[var(--color-ink)]">{value ?? '—'}</dd>
          </div>
        ))}
      </dl>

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
          <div className="flex flex-col divide-y divide-[var(--color-hairline)]">
            {data?.priority_attention.slice(0, 8).map((item) => (
              <button
                key={item.grievance_id}
                type="button"
                onClick={() => navigate(`/app/admin/grievances?search=${encodeURIComponent(item.grievance_id)}`)}
                className="flex items-center gap-3 py-3 text-left cursor-pointer hover:bg-[var(--color-canvas)]"
              >
                <RecordIdentity title={item.title} meta={[item.grievance_id, item.assigned_department].filter(Boolean).join(' · ')} />
                <StatusBadge status={item.sla_status || item.bucket} label={item.bucket.replaceAll('_', ' ').toUpperCase()} />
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
                  <td className="px-6 py-3 type-body-sm" style={{ color: 'var(--color-primary)', fontWeight: 600 }}><RecordIdentity kind="person" title={d.department_name} /></td>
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
                <th className="type-body-xs px-5 py-3 text-right">Role</th>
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
                  <td className="px-6 py-3 type-body-sm" style={{ color: 'var(--color-primary)', fontWeight: 600 }}><RecordIdentity kind="person" title={o.full_name} /></td>
                  <td className="px-4 py-3 type-body-xs">{o.department_name || 'Global / Officer'}</td>
                  <td className="px-4 py-3 type-body-xs">{o.assigned_grievances}</td>
                  <td className="px-4 py-3 type-body-xs">{o.pending}</td>
                  <td className="px-4 py-3 type-body-xs">{o.resolved}</td>
                  <td className="px-4 py-3 type-body-xs">{o.overdue}</td>
                  <td className="px-6 py-3 text-right type-body-xs" style={{ color: 'var(--color-muted)' }}>
                    {o.last_activity_at ? new Date(o.last_activity_at).toLocaleDateString() : 'Unavailable'}
                  </td>
                  <td className="px-5 text-right"><StatusBadge status={o.role} showIcon={false} /></td>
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
          <p className="gg-state" data-state="empty">No recent operational events.</p>
        ) : (
          <ActivityList items={data?.recent_activity.slice(0, 8) ?? []} />
        )}
      </Card>
    </div>
  )
}
