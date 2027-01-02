import { StatusBadge } from '../../components/StatusBadge'
import { RecordIdentity } from '../../components/RecordIdentity'
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock, FileText } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Card, KpiCard, NumberTicker } from '../../components'
import {
  fetchAdminDepartmentDetail,
  type AdminDepartmentDetailResponse,
} from '../../services/adminOpsService'

export function AdminDepartmentDetailPage() {
  const { departmentId = '' } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState<AdminDepartmentDetailResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetchAdminDepartmentDetail(departmentId, controller.signal)
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load department detail')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [departmentId, attempt])

  if (loading) return <Card><p className="gg-state" data-state="loading" role="status">Loading department details…</p></Card>
  if (error || !data) return <Card><p className="gg-state" data-state="error" role="alert">{error || 'Not found'} <button type="button" className="ml-2 underline" onClick={() => { setLoading(true); setError(null); setAttempt(n => n + 1) }}>Retry</button></p></Card>

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <Button variant="secondary" onClick={() => navigate('/app/admin/departments')}>
          <ArrowLeft size={15} aria-hidden="true" /> Back
        </Button>
        <h2 className="type-heading-md m-0">{data.summary.department_name}</h2>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <KpiCard label="Total Assigned" value={<NumberTicker value={data.summary.total_assigned} />} caption="Workload" delta="Total" icon={FileText} />
        <KpiCard label="Pending" value={<NumberTicker value={data.summary.pending} />} caption="Open cases" delta="Active" icon={Clock} />
        <KpiCard label="Overdue" value={<NumberTicker value={data.summary.overdue} />} caption="SLA breached" delta="Alert" icon={AlertTriangle} />
        <KpiCard label="Resolution Rate" value={<NumberTicker value={data.summary.resolution_rate} decimals={Number.isInteger(data.summary.resolution_rate) ? 0 : 1} suffix="%" />} caption={data.summary.avg_resolution_hours != null ? `Avg ${data.summary.avg_resolution_hours}h` : 'No avg yet'} delta="Outcome" icon={CheckCircle2} />
      </div>

      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="px-6 py-4" style={{ borderBottom: '1px solid var(--color-hairline)' }}>
          <h3 className="type-heading-sm m-0">Department Officers &amp; Staff</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr style={{ backgroundColor: 'var(--color-surface)', borderBottom: '1px solid var(--color-hairline)' }}>
                <th className="type-body-xs px-6 py-3">Name</th>
                <th className="type-body-xs px-4 py-3">Assigned</th>
                <th className="type-body-xs px-4 py-3">Pending</th>
                <th className="type-body-xs px-4 py-3">Resolved</th>
                <th className="type-body-xs px-6 py-3 text-right">Overdue</th>
                <th className="type-body-xs px-5 py-3 text-right">Role</th>
                </tr>
            </thead>
            <tbody>
              {data.officers.map((o) => (
                <tr
                  key={o.user_id}
                  onClick={() => navigate(`/app/admin/officers/${encodeURIComponent(o.user_id)}`)}
                  className="cursor-pointer"
                  style={{ borderBottom: '1px solid var(--color-hairline)' }}
                >
                  <td className="px-6 py-3 type-body-sm font-semibold" style={{ color: 'var(--color-primary)' }}><RecordIdentity kind="person" title={o.full_name} /></td>
                  <td className="px-4 py-3 type-body-xs">{o.assigned_grievances}</td>
                  <td className="px-4 py-3 type-body-xs">{o.pending}</td>
                  <td className="px-4 py-3 type-body-xs">{o.resolved}</td>
                  <td className="px-6 py-3 text-right type-body-xs">{o.overdue}</td>
                  <td className="px-5 text-right"><StatusBadge status={o.role} showIcon={false} /></td>
                  </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
