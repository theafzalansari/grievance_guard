import { AlertCircle, ChevronLeft, ChevronRight, Eye, Inbox, RefreshCw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card } from '../components'
import { useGrievances } from '../hooks/useGrievances'
import {
  fetchGrievanceById,
  updateGrievanceStatus,
  type Grievance,
  type GrievanceLanguage,
  type GrievanceStatus,
} from '../services/grievanceService'

const ALLOWED_TRANSITIONS: Record<GrievanceStatus, readonly GrievanceStatus[]> = {
  submitted: ['triaged', 'in_review', 'escalated'],
  triaged: ['in_review', 'escalated', 'resolved'],
  in_review: ['escalated', 'resolved'],
  escalated: ['in_review', 'resolved'],
  resolved: ['closed', 'in_review'],
  closed: [],
}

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
const PRIORITIES = ['', 'low', 'medium', 'high', 'critical'] as const

export function GrievancesPage() {
  const navigate = useNavigate()
  const grievances = useGrievances({ page: 1, page_size: 10 })
  const [searchInput, setSearchInput] = useState('')

  const [selectedDetail, setSelectedDetail] = useState<Grievance | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [statusUpdating, setStatusUpdating] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      if ((grievances.filters.search ?? '') !== searchInput) {
        grievances.updateFilters({ search: searchInput })
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [searchInput, grievances])

  const handleViewDetail = async (grievanceId: string) => {
    setDetailLoading(true)
    setDetailError(null)
    setStatusMessage(null)
    try {
      const detail = await fetchGrievanceById(grievanceId)
      setSelectedDetail(detail)
    } catch (err: unknown) {
      setDetailError(err instanceof Error ? err.message : 'Unable to load grievance details')
    } finally {
      setDetailLoading(false)
    }
  }

  const handleStatusTransition = async (grievanceId: string, nextStatus: GrievanceStatus) => {
    setStatusUpdating(true)
    setDetailError(null)
    setStatusMessage(null)
    try {
      const updated = await updateGrievanceStatus(grievanceId, nextStatus)
      setSelectedDetail(updated)
      setStatusMessage(`Status updated to ${updated.status}.`)
      grievances.refresh()
    } catch (err: unknown) {
      setDetailError(err instanceof Error ? err.message : 'Unable to update grievance status')
    } finally {
      setStatusUpdating(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Filter & Action Toolbar */}
      <Card>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 flex-1">
            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Search ID
              </span>
              <input
                type="text"
                placeholder="e.g. GG-2026-"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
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
                Priority
              </span>
              <select
                value={grievances.filters.priority ?? ''}
                onChange={(e) =>
                  grievances.updateFilters({
                    priority: e.target.value as 'low' | 'medium' | 'high' | 'critical' | '',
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
                {PRIORITIES.map((p) => (
                  <option key={p || 'all'} value={p}>
                    {p ? p.toUpperCase() : 'All Priorities'}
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
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Priority
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Status
                    </th>
                    <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Details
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
                      <td className="px-4 py-4 align-top whitespace-nowrap">
                        <span className="type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                          {(item.priority ?? 'medium').toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-4 align-top whitespace-nowrap">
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
                      <td className="px-6 py-4 align-top text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleViewDetail(item.grievance_id)}
                          aria-label={`Inspect ${item.grievance_id}`}
                          className="inline-flex items-center gap-1 type-body-xs px-3 py-1.5 cursor-pointer"
                          style={{
                            borderRadius: 'var(--radius-full)',
                            backgroundColor: 'var(--color-surface)',
                            border: '1px solid var(--color-hairline)',
                            color: 'var(--color-primary)',
                            fontWeight: 600,
                          }}
                        >
                          <Eye size={13} strokeWidth={1.75} aria-hidden="true" />
                          View
                        </button>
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

      {/* Detailed Record View (GET /api/v1/grievances/{grievance_id}) */}
      {(detailLoading || detailError || selectedDetail) && (
        <Card aria-label="Grievance detail panel">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="type-heading-sm">
                {selectedDetail
                  ? `Grievance Record · ${selectedDetail.grievance_id}`
                  : 'Grievance Record'}
              </h3>
              <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                Retrieved live via GET /api/v1/grievances/{selectedDetail?.grievance_id ?? ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedDetail(null)
                setDetailError(null)
              }}
              aria-label="Close detail panel"
              className="inline-flex items-center justify-center cursor-pointer"
              style={{
                minWidth: '36px',
                minHeight: '36px',
                borderRadius: 'var(--radius-full)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-canvas)',
                color: 'var(--color-ink)',
              }}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {detailLoading && (
            <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
              Loading full grievance record…
            </p>
          )}

          {detailError && (
            <p className="type-body-sm m-0" style={{ color: 'var(--color-primary)' }}>
              {detailError}
            </p>
          )}

          {selectedDetail && (
            <dl
              className="m-0 grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2 lg:grid-cols-3"
              style={{ borderTop: '1px solid var(--color-hairline)' }}
            >
              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Title
                </dt>
                <dd className="type-body-md m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {selectedDetail.title}
                </dd>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Description
                </dt>
                <dd className="type-body-sm m-0 mt-1 whitespace-pre-wrap" style={{ color: 'var(--color-body)' }}>
                  {selectedDetail.description}
                </dd>
              </div>
              {selectedDetail.attachments && selectedDetail.attachments.length > 0 && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                    Evidence Photos
                  </dt>
                  <dd className="m-0 mt-2 flex flex-wrap gap-2">
                    {selectedDetail.attachments.map((attachment) => (
                      <img
                        key={attachment.id}
                        src={`data:${attachment.mime_type};base64,${attachment.data_base64}`}
                        alt={attachment.filename}
                        loading="lazy"
                        className="h-20 w-20 rounded border border-[var(--color-hairline)] object-cover"
                      />
                    ))}
                  </dd>
                </div>
              )}
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Category & Subcategory
                </dt>
                <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                  {selectedDetail.category}
                  {selectedDetail.subcategory ? ` — ${selectedDetail.subcategory}` : ''}
                </dd>
              </div>
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Department
                </dt>
                <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                  {selectedDetail.assigned_department || 'Unassigned'}
                </dd>
              </div>
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Policy Safeguards
                </dt>
                <dd className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>
                  {selectedDetail.is_sensitive ? 'Sensitive · ' : 'Standard · '}
                  {selectedDetail.identity_hiding_required ? 'Identity Protected' : 'Standard Privacy'}
                </dd>
              </div>
              {selectedDetail.potential_duplicates && selectedDetail.potential_duplicates.length > 0 && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                    Advisory Duplicate Candidates ({selectedDetail.potential_duplicates.length})
                  </dt>
                  <dd className="m-0 mt-1.5 flex flex-wrap gap-2">
                    {selectedDetail.potential_duplicates.map((dup) => (
                      <span
                        key={`${dup.source}-${dup.grievance_id}`}
                        className="type-body-xs px-2.5 py-1"
                        style={{
                          backgroundColor: 'var(--color-surface)',
                          border: '1px solid var(--color-hairline)',
                          borderRadius: 'var(--radius-full)',
                          color: 'var(--color-ink)',
                        }}
                      >
                        {dup.grievance_id} ({Math.round(dup.similarity_score * 100)}% match)
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              <div className="sm:col-span-2 lg:col-span-3 pt-3" style={{ borderTop: '1px solid var(--color-hairline)' }}>
                <dt className="type-body-xs mb-2" style={{ color: 'var(--color-muted)' }}>
                  Officer Status Action (Current: <strong>{selectedDetail.status}</strong>)
                </dt>
                <dd className="m-0 flex flex-wrap items-center gap-2">
                  {ALLOWED_TRANSITIONS[selectedDetail.status].length === 0 ? (
                    <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                      No further status transitions permitted for closed grievances.
                    </span>
                  ) : (
                    ALLOWED_TRANSITIONS[selectedDetail.status].map((nextStatus) => (
                      <Button
                        key={nextStatus}
                        variant={nextStatus === 'resolved' ? 'primary' : 'secondary'}
                        disabled={statusUpdating}
                        onClick={() => handleStatusTransition(selectedDetail.grievance_id, nextStatus)}
                      >
                        Mark {nextStatus.replace('_', ' ')}
                      </Button>
                    ))
                  )}
                  {statusMessage && (
                    <span className="type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                      {statusMessage}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          )}
        </Card>
      )}
    </div>
  )
}
