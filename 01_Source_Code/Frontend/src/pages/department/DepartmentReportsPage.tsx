import { BarChart3 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card, KpiCard, NumberTicker } from '../../components'
import {
  fetchDepartmentReports,
  type DepartmentReportsResponse,
} from '../../services/roleWorkspaceService'

export function DepartmentReportsPage() {
  const [data, setData] = useState<DepartmentReportsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetchDepartmentReports(controller.signal)
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load department reports')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [attempt])

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <Card surface="canvas">
          <p className="gg-state" data-state="error" role="alert">{error} <button type="button" className="ml-2 underline" onClick={() => { setLoading(true); setError(null); setAttempt(n => n + 1) }}>Retry</button></p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Total Volume" value={data ? <NumberTicker value={data.total_volume} /> : '—'} caption={loading ? 'Loading…' : 'Department total'} icon={BarChart3} />
        <KpiCard label="Resolved" value={data ? <NumberTicker value={data.resolved_count} /> : '—'} caption="Completed cases" icon={BarChart3} />
        <KpiCard label="Pending Workload" value={data ? <NumberTicker value={data.pending_workload} /> : '—'} caption="Open cases" icon={BarChart3} />
        <KpiCard label="SLA Compliance" value={data ? <NumberTicker value={data.sla_compliance_percentage} decimals={Number.isInteger(data.sla_compliance_percentage) ? 0 : 1} suffix="%" /> : '—'} caption="Non-breached ratio" icon={BarChart3} />
      </div>

      <Card surface="canvas">
        <h2 className="type-heading-sm mb-3">Category-wise Distribution</h2>
        {data && Object.keys(data.category_distribution).length === 0 ? (
          <p className="gg-state" data-state="empty">No category records yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {Object.entries(data?.category_distribution ?? {}).map(([cat, count]) => (
              <li
                key={cat}
                className="flex items-center justify-between py-2"
                style={{ borderBottom: '1px solid var(--color-hairline)' }}
              >
                <span className="type-body-sm" style={{ color: 'var(--color-ink)' }}>{cat}</span>
                <span className="type-body-sm" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>{count}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
