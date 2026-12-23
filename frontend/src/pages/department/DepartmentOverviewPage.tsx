import { AlertTriangle, CheckCircle2, Clock, FileText, Inbox } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, KpiCard, NumberTicker } from '../../components'
import {
  fetchDepartmentOverview,
  type DepartmentOverviewResponse,
} from '../../services/roleWorkspaceService'

export function DepartmentOverviewPage() {
  const navigate = useNavigate()
  const [data, setData] = useState<DepartmentOverviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchDepartmentOverview(controller.signal)
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load department overview')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
              {data ? `${data.department_id} · ${data.department_name ?? ''}` : 'Department Queue'}
            </p>
            <h2 className="type-heading-lg m-0 mt-1">Department Redressal Overview</h2>
            <p className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
              Monitor assigned complaints, SLA deadlines, and resolution workload for your
              department.
            </p>
          </div>
          <Button variant="primary" onClick={() => navigate('/department/grievances')}>
            Manage Department Queue
          </Button>
        </div>
      </Card>

      {error && (
        <Card surface="canvas">
          <p className="type-body-sm m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
            {error}
          </p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Assigned"
          value={data ? <NumberTicker value={data.total_assigned} /> : '—'}
          caption={loading ? 'Loading…' : 'Scoped to department'}
          icon={FileText}
        />
        <KpiCard
          label="Newly Assigned"
          value={data ? <NumberTicker value={data.newly_assigned} /> : '—'}
          caption="Submitted or triaged"
          icon={Inbox}
        />
        <KpiCard
          label="Pending / In Progress"
          value={data ? <NumberTicker value={data.in_progress} /> : '—'}
          caption={`${data?.pending_review ?? 0} in review`}
          icon={Clock}
        />
        <KpiCard
          label="Resolved"
          value={data ? <NumberTicker value={data.resolved} /> : '—'}
          caption="Completed by department"
          icon={CheckCircle2}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <KpiCard
          label="SLA At Risk"
          value={data ? <NumberTicker value={data.sla_at_risk} /> : '—'}
          caption="Approaching SLA deadline"
          icon={AlertTriangle}
        />
        <KpiCard
          label="Overdue (Breached)"
          value={data ? <NumberTicker value={data.overdue} /> : '—'}
          caption="Exceeded category SLA target"
          icon={AlertTriangle}
        />
      </div>
    </div>
  )
}
