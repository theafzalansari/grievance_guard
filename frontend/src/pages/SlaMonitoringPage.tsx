import { Clock, RefreshCw } from 'lucide-react'
import { Button, Card } from '../components'
import { getPhaseLabel } from '../data/roadmap'
import { useDashboardSummary } from '../hooks/useDashboardSummary'
import { useReferenceData } from '../hooks/useReferenceData'

export function SlaMonitoringPage() {
  const referenceData = useReferenceData()
  const summary = useDashboardSummary()

  const handleRefresh = () => {
    referenceData.refresh()
    summary.refresh()
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <Clock size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
              <h2 className="type-heading-sm">Category SLA Reference & Basic Elapsed Check</h2>
            </div>
            <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
              Displays configured <code>sla_days</code> from <code>grievance_categories</code> and
              current open grievances meeting elapsed SLA days (
              <strong>{summary.state === 'ready' ? summary.data.sla_at_risk : '—'}</strong>).
              Predictive SLA risk intelligence and automated breach alerts are planned for{' '}
              {getPhaseLabel(8)}.
            </p>
          </div>
          <Button variant="secondary" onClick={handleRefresh}>
            <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </Card>

      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="px-6 py-4" style={{ borderBottom: '1px solid var(--color-hairline)' }}>
          <h3 className="type-heading-sm">Configured Category SLA Targets</h3>
        </div>

        {referenceData.state === 'loading' && (
          <div className="px-6 py-8">
            <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
              Loading category SLA configurations…
            </p>
          </div>
        )}

        {referenceData.state === 'error' && (
          <div className="px-6 py-8">
            <p className="type-body-sm m-0" style={{ color: 'var(--color-primary)' }}>
              {referenceData.error}
            </p>
          </div>
        )}

        {referenceData.state === 'ready' && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    borderBottom: '1px solid var(--color-hairline)',
                  }}
                >
                  <th className="type-body-xs px-6 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    Category ID
                  </th>
                  <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    Category & Subcategory
                  </th>
                  <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    Department
                  </th>
                  <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    Default Priority
                  </th>
                  <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    SLA Target
                  </th>
                </tr>
              </thead>
              <tbody>
                {referenceData.categories.map((cat) => (
                  <tr key={cat.category_id} style={{ borderBottom: '1px solid var(--color-hairline)' }}>
                    <td className="px-6 py-3 type-body-sm" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                      {cat.category_id}
                    </td>
                    <td className="px-4 py-3">
                      <p className="type-body-sm m-0" style={{ color: 'var(--color-body)', fontWeight: 500 }}>
                        {cat.category}
                      </p>
                      <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                        {cat.subcategory}
                      </p>
                    </td>
                    <td className="px-4 py-3 type-body-sm" style={{ color: 'var(--color-muted)' }}>
                      {cat.responsible_department}
                    </td>
                    <td className="px-4 py-3 type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                      {cat.default_priority}
                    </td>
                    <td className="px-6 py-3 text-right type-body-sm" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                      {cat.sla_days} {cat.sla_days === 1 ? 'day' : 'days'}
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
