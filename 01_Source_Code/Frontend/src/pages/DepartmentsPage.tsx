import { AlertCircle, Building2, RefreshCw } from 'lucide-react'
import { useMemo } from 'react'
import { Button, Card } from '../components'
import { useDashboardSummary } from '../hooks/useDashboardSummary'
import { useReferenceData } from '../hooks/useReferenceData'

export function DepartmentsPage() {
  const referenceData = useReferenceData()
  const summary = useDashboardSummary()

  const categoriesByDept = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const cat of referenceData.categories) {
      const list = map.get(cat.responsible_department_id) ?? []
      if (!list.includes(cat.category)) {
        list.push(cat.category)
      }
      map.set(cat.responsible_department_id, list)
    }
    return map
  }, [referenceData.categories])

  const countsByDept =
    summary.state === 'ready' ? summary.data.department_grievance_counts : {}

  const handleRefresh = () => {
    referenceData.refresh()
    summary.refresh()
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="type-heading-sm">Department Reference Directory</h2>
            <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
              Loaded from <code>department_directory</code> (Phase 1 reference collection) with
              responsible categories from <code>grievance_categories</code> and live grievance
              counts from operational <code>grievances</code>. Distinct from the operational{' '}
              <code>departments</code> master collection.
            </p>
          </div>
          <Button variant="secondary" onClick={handleRefresh}>
            <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
            {referenceData.state === 'error' || summary.state === 'error' ? 'Retry' : 'Refresh'}
          </Button>
        </div>
      </Card>

      {referenceData.state === 'loading' && (
        <Card surface="canvas">
          <p className="gg-state" data-state="loading" role="status">Loading department directory…</p>
        </Card>
      )}

      {summary.state === 'error' && <p role="alert">Department totals are unavailable. Retry to refresh.</p>}
      {referenceData.state === 'error' && (
        <Card surface="canvas">
          <div className="flex items-start gap-3">
            <AlertCircle size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)', marginTop: '2px' }} />
            <div>
              <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                Unable to load department directory
              </p>
              <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                {referenceData.error}
              </p>
            </div>
          </div>
        </Card>
      )}

      {referenceData.state === 'ready' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {referenceData.departments.map((dept) => {
            const responsibleCategories = categoriesByDept.get(dept.department_id) ?? []
            const grievanceCount = countsByDept[dept.department_id] ?? 0
            return (
              <Card key={dept.department_id} surface="canvas">
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="flex items-center gap-2">
                    <Building2 size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                    <h3 className="text-base sm:text-lg font-semibold leading-snug">{dept.department_name}</h3>
                  </div>
                  <span
                    className="text-xs font-medium tabular-nums px-2.5 py-1 shrink-0"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      border: '1px solid var(--color-hairline)',
                      borderRadius: 'var(--radius-full)',
                      color: 'var(--color-ink)',
                      fontWeight: 600,
                    }}
                  >
                    {dept.department_id}
                  </span>
                </div>

                <p className="text-sm leading-relaxed m-0" style={{ color: 'var(--color-body)' }}>
                  {dept.service_scope}
                </p>

                <dl
                  className="m-0 mt-4 pt-3 grid grid-cols-1 gap-2 sm:grid-cols-2"
                  style={{ borderTop: '1px solid var(--color-hairline)' }}
                >
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide" style={{ color: 'var(--color-muted)' }}>
                      Jurisdiction
                    </dt>
                    <dd className="text-base font-semibold m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                      {dept.jurisdiction_type}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide" style={{ color: 'var(--color-muted)' }}>
                      Assigned Grievances
                    </dt>
                    <dd className="text-xl font-semibold tabular-nums m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                      {grievanceCount}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium uppercase tracking-wide" style={{ color: 'var(--color-muted)' }}>
                      Responsible Categories
                    </dt>
                    <dd className="text-sm leading-relaxed m-0 mt-1" style={{ color: 'var(--color-body)' }}>
                      {responsibleCategories.length > 0
                        ? responsibleCategories.join(', ')
                        : 'No mapped categories'}
                    </dd>
                  </div>
                </dl>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
