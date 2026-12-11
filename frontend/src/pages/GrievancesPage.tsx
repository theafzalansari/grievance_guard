import { AlertCircle, ChevronLeft, ChevronRight, Inbox, RefreshCw } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button, Card } from '../components'
import { useGrievances } from '../hooks/useGrievances'
import type { GrievanceLanguage, GrievanceStatus } from '../services/grievanceService'

const LANGUAGES: readonly (GrievanceLanguage | '')[] = ['', 'Marathi', 'Hindi', 'English']
const STATUSES: readonly (GrievanceStatus | '')[] = [
  '',
  'submitted',
  'triaged',
  'in_review',
  'escalated',
  'resolved',
  'closed',
]

export function GrievancesPage() {
  const navigate = useNavigate()
  const grievances = useGrievances({ page: 1, page_size: 10 })

  return (
    <div className="flex flex-col gap-6">
      {/* Filter & Action Toolbar */}
      <Card>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 flex-1">
            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Language
              </span>
              <select
                value={grievances.filters.language ?? ''}
                onChange={(e) =>
                  grievances.updateFilters({
                    language: e.target.value as GrievanceLanguage | '',
                  })
                }
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang || 'all'} value={lang}>
                    {lang || 'All Languages'}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Status
              </span>
              <select
                value={grievances.filters.status ?? ''}
                onChange={(e) =>
                  grievances.updateFilters({
                    status: e.target.value as GrievanceStatus | '',
                  })
                }
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              >
                {STATUSES.map((st) => (
                  <option key={st || 'all'} value={st}>
                    {st ? st.replace('_', ' ') : 'All Statuses'}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Category
              </span>
              <input
                type="text"
                placeholder="Filter category"
                value={grievances.filters.category ?? ''}
                onChange={(e) => grievances.updateFilters({ category: e.target.value })}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Department
              </span>
              <input
                type="text"
                placeholder="Filter department"
                value={grievances.filters.department ?? ''}
                onChange={(e) => grievances.updateFilters({ department: e.target.value })}
                className="px-3 type-body-sm"
                style={{
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  backgroundColor: 'var(--color-canvas)',
                  color: 'var(--color-ink)',
                }}
              />
            </label>
          </div>

          <div className="shrink-0">
            <Button variant="secondary" onClick={grievances.refresh}>
              <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </div>
      </Card>

      {/* Results Container */}
      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          className="flex items-center justify-between px-6 py-4"
          style={{ borderBottom: '1px solid var(--color-hairline)' }}
        >
          <h2 className="type-heading-sm">Grievances Ledger</h2>
          {grievances.state === 'ready' && (
            <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
              {grievances.data.total} {grievances.data.total === 1 ? 'record' : 'records'}
            </span>
          )}
        </div>

        {/* Loading State */}
        {grievances.state === 'loading' && (
          <div className="px-6 py-12 text-center">
            <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
              Loading grievances from FastAPI…
            </p>
          </div>
        )}

        {/* Error State */}
        {grievances.state === 'error' && (
          <div className="px-6 py-12 text-center">
            <AlertCircle
              size={28}
              strokeWidth={1.5}
              aria-hidden="true"
              className="mx-auto mb-3"
              style={{ color: 'var(--color-muted)' }}
            />
            <p className="type-body-md m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              Unable to load grievances
            </p>
            <p
              className="type-body-sm m-0 mt-2 mx-auto"
              style={{ color: 'var(--color-muted)', maxWidth: '440px' }}
            >
              {grievances.error}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Button variant="primary" onClick={grievances.refresh}>
                Retry
              </Button>
              <Button variant="secondary" onClick={() => navigate('/app/settings')}>
                Check System Health
              </Button>
            </div>
          </div>
        )}

        {/* Empty State */}
        {grievances.state === 'ready' && grievances.data.items.length === 0 && (
          <div className="px-6 py-12 text-center">
            <Inbox
              size={28}
              strokeWidth={1.5}
              aria-hidden="true"
              className="mx-auto mb-3"
              style={{ color: 'var(--color-faint)' }}
            />
            <p className="type-body-md m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              No grievances found
            </p>
            <p
              className="type-body-sm m-0 mt-2 mx-auto"
              style={{ color: 'var(--color-muted)', maxWidth: '440px' }}
            >
              The MongoDB grievances collection currently contains no matching records.
            </p>
          </div>
        )}

        {/* Data Table */}
        {grievances.state === 'ready' && grievances.data.items.length > 0 && (
          <>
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
                      Grievance ID
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Title & Location
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Category
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Department
                    </th>
                    <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {grievances.data.items.map((item) => (
                    <tr
                      key={item.grievance_id}
                      style={{ borderBottom: '1px solid var(--color-hairline)' }}
                    >
                      <td className="px-6 py-4 align-top whitespace-nowrap">
                        <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                          {item.grievance_id}
                        </p>
                        <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                          {item.language}
                        </p>
                      </td>
                      <td className="px-4 py-4 align-top" style={{ minWidth: '240px' }}>
                        <p className="type-body-sm m-0" style={{ color: 'var(--color-body)', fontWeight: 500 }}>
                          {item.title}
                        </p>
                        <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                          {item.location.village_or_city}, {item.location.taluka}, {item.location.district}
                        </p>
                      </td>
                      <td className="px-4 py-4 align-top whitespace-nowrap">
                        <span className="type-body-sm" style={{ color: 'var(--color-body)' }}>
                          {item.category}
                        </span>
                      </td>
                      <td className="px-4 py-4 align-top whitespace-nowrap">
                        <span className="type-body-sm" style={{ color: 'var(--color-muted)' }}>
                          {item.assigned_department || 'Unassigned'}
                        </span>
                      </td>
                      <td className="px-6 py-4 align-top text-right whitespace-nowrap">
                        <span
                          className="inline-block type-body-xs px-2.5 py-1"
                          style={{
                            borderRadius: 'var(--radius-full)',
                            backgroundColor: 'var(--color-surface)',
                            border: '1px solid var(--color-hairline)',
                            color: 'var(--color-ink)',
                            fontWeight: 600,
                          }}
                        >
                          {item.status.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            {grievances.data.total_pages > 1 && (
              <div
                className="flex items-center justify-between px-6 py-3"
                style={{ backgroundColor: 'var(--color-surface)' }}
              >
                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Page {grievances.data.page} of {grievances.data.total_pages}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    disabled={grievances.data.page <= 1}
                    onClick={() =>
                      grievances.updateFilters({ page: grievances.data.page - 1 })
                    }
                  >
                    <ChevronLeft size={15} strokeWidth={1.75} aria-hidden="true" />
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={grievances.data.page >= grievances.data.total_pages}
                    onClick={() =>
                      grievances.updateFilters({ page: grievances.data.page + 1 })
                    }
                  >
                    Next
                    <ChevronRight size={15} strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  )
}
