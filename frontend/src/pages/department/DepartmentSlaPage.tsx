import { ThemedSelect } from '../../components/ThemedSelect'
import { Clock, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button, Card } from '../../components'
import { fetchDepartmentSla } from '../../services/roleWorkspaceService'
import type { SlaGrievanceListResponse } from '../../services/slaService'

export function DepartmentSlaPage() {
  const [slaStatus, setSlaStatus] = useState('')
  const [data, setData] = useState<SlaGrievanceListResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setRefreshTick((t) => t + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchDepartmentSla({ sla_status: slaStatus, page: 1, page_size: 20 }, controller.signal)
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load department SLA data')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [slaStatus, refreshTick])

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Clock size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <h2 className="type-heading-sm m-0">Department SLA Monitoring</h2>
          </div>
          <div className="flex items-center gap-3">
            <ThemedSelect
              aria-label="Filter SLA Status"
              value={slaStatus}
              onChange={(e) => {
                setLoading(true)
                setSlaStatus(e.target.value)
              }}
              className="px-3 type-body-sm"
              style={{
                minHeight: 'var(--target-min-height)',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-canvas)',
                color: 'var(--color-ink)',
              }}
            >
              <option value="">All SLA States</option>
              <option value="ON_TRACK">ON_TRACK</option>
              <option value="AT_RISK">AT_RISK</option>
              <option value="BREACHED">BREACHED</option>
              <option value="RESOLVED">RESOLVED</option>
            </ThemedSelect>
            <Button variant="secondary" onClick={refresh}>
              <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </div>
      </Card>

      {error && (
        <Card surface="canvas">
          <p className="type-body-sm m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>{error}</p>
        </Card>
      )}

      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <p className="type-body-sm px-6 py-8 m-0 text-center" style={{ color: 'var(--color-muted)' }}>
            Loading department SLA records…
          </p>
        ) : data && data.items.length === 0 ? (
          <p className="type-body-sm px-6 py-8 m-0 text-center" style={{ color: 'var(--color-muted)' }}>
            No SLA records match the filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr style={{ backgroundColor: 'var(--color-surface)', borderBottom: '1px solid var(--color-hairline)' }}>
                  <th className="type-body-xs px-6 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Grievance ID</th>
                  <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Title &amp; Category</th>
                  <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Due Date</th>
                  <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>SLA Status</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((item) => (
                  <tr key={item.grievance_id} style={{ borderBottom: '1px solid var(--color-hairline)' }}>
                    <td className="px-6 py-3.5 type-body-xs whitespace-nowrap" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                      {item.grievance_id}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 500 }}>
                        {item.title}
                      </p>
                      <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                        {item.category}
                        {typeof item.priority_score === 'number' ? ` · Priority ${item.priority_score}/125` : ''}
                      </p>
                      {item.risk_explanation && (
                        <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                          {item.risk_explanation}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 type-body-xs" style={{ color: 'var(--color-muted)' }}>
                      <div>{item.due_date ? new Date(item.due_date).toLocaleDateString() : '—'}</div>
                      {item.predicted_completion_date && (
                        <div className="mt-0.5">
                          Pred: {new Date(item.predicted_completion_date).toLocaleDateString()}
                          {item.prediction_confidence ? ` (${item.prediction_confidence})` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-right type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                      {item.sla_status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
