import { ThemedSelect } from '../../components/ThemedSelect'
import { Eye, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button, Card, Modal, StatusBadge } from '../../components'
import { OrderTracker, trackerStateForStatus } from '../../components/animated/OrderTracker'
import { CitizenResolutionPanel } from '../../components/CitizenResolutionPanel'
import { LinkedIncidentCard } from '../../components/LinkedIncidentCard'
import {
  fetchCitizenGrievanceDetail,
  fetchCitizenGrievances,
  type CitizenGrievanceListResponse,
  type CitizenGrievanceSummary,
} from '../../services/roleWorkspaceService'

const STATUSES = [
  '',
  'submitted',
  'triaged',
  'in_review',
  'escalated',
  'pending_citizen_confirmation',
  'reopened',
  'resolved',
  'closed',
] as const

export function CitizenGrievancesPage() {
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<CitizenGrievanceListResponse | null>(null)
  const [selected, setSelected] = useState<CitizenGrievanceSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setRefreshTick((t) => t + 1)
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput)
      setPage(1)
    }, 250)
    return () => clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const controller = new AbortController()
    fetchCitizenGrievances({ search, status: statusFilter, page, page_size: 10 }, controller.signal)
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load your grievances')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [search, statusFilter, page, refreshTick])

  const handleView = async (grievanceId: string) => {
    try {
      const detail = await fetchCitizenGrievanceDetail(grievanceId)
      setSelected(detail)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load grievance details')
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 flex-1">
            <label className="flex flex-col gap-1.5">
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Search Tracking ID
              </span>
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="GG-2026-"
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
                Status
              </span>
              <ThemedSelect
                value={statusFilter}
                onChange={(e) => {
                  setLoading(true)
                  setStatusFilter(e.target.value)
                  setPage(1)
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
                {STATUSES.map((st) => (
                  <option key={st || 'all'} value={st}>
                    {st ? st.replace('_', ' ') : 'All Statuses'}
                  </option>
                ))}
              </ThemedSelect>
            </label>
          </div>
          <Button variant="secondary" onClick={refresh}>
            <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
            Refresh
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

      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <p className="type-body-sm px-6 py-8 m-0 text-center" style={{ color: 'var(--color-muted)' }}>
            Loading your grievances…
          </p>
        ) : data && data.items.length === 0 ? (
          <p className="type-body-sm px-6 py-8 m-0 text-center" style={{ color: 'var(--color-muted)' }}>
            No grievances found.
          </p>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr style={{ backgroundColor: 'var(--color-surface)', borderBottom: '1px solid var(--color-hairline)' }}>
                  <th className="type-body-xs px-5 py-3 w-[150px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Tracking ID</th>
                  <th className="type-body-xs px-4 py-3 min-w-[200px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Title &amp; Category</th>
                  <th className="type-body-xs px-4 py-3 hidden sm:table-cell w-[160px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Department</th>
                  <th className="type-body-xs px-4 py-3 w-[170px]" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Status</th>
                  <th className="type-body-xs px-5 py-3 text-right sticky right-0 z-10 w-[100px]" style={{ color: 'var(--color-muted)', fontWeight: 600, backgroundColor: 'var(--color-surface)' }}>Details</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((item) => (
                  <tr key={item.grievance_id} className="transition-colors hover:bg-[var(--color-surface-soft)]" style={{ borderBottom: '1px solid var(--color-hairline)' }}>
                    <td className="px-5 py-3.5 type-body-xs font-mono whitespace-nowrap" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                      {item.grievance_id}
                    </td>
                    <td className="px-4 py-3.5 max-w-[240px]">
                      <p className="type-body-sm m-0 truncate" style={{ color: 'var(--color-ink)', fontWeight: 500 }} title={item.title}>{item.title}</p>
                      <p className="type-body-xs m-0 truncate" style={{ color: 'var(--color-muted)' }} title={item.category}>{item.category}</p>
                    </td>
                    <td className="px-4 py-3.5 type-body-xs hidden sm:table-cell max-w-[160px]" style={{ color: 'var(--color-muted)' }}>
                      <span className="block truncate" title={item.assigned_department || 'Pending'}>
                        {item.assigned_department || 'Pending'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap sticky right-0" style={{ backgroundColor: 'var(--color-canvas)' }}>
                      <Button variant="secondary" onClick={() => handleView(item.grievance_id)}>
                        <Eye size={14} strokeWidth={1.75} aria-hidden="true" />
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? selected.grievance_id : 'Grievance Details'}
        subtitle={selected?.title}
        ariaLabel="Citizen grievance detail modal"
      >
        {selected && (
          <div className="flex flex-col gap-4">
            <p className="type-body-sm m-0 whitespace-pre-wrap" style={{ color: 'var(--color-body)' }}>
              {selected.description}
            </p>
            <div className="pt-3" style={{ borderTop: '1px solid var(--color-hairline)' }}>
              <OrderTracker
                ariaLabel="Status stages"
                {...trackerStateForStatus(selected.status)}
              />
            </div>
            <dl className="m-0 grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2" style={{ borderTop: '1px solid var(--color-hairline)' }}>
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>Current Status</dt>
                <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {selected.status.replace('_', ' ')}
                </dd>
              </div>
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>Assigned Department</dt>
                <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {selected.assigned_department || 'Pending assignment'}
                </dd>
              </div>
              {selected.sla && (
                <div className="sm:col-span-2">
                  <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>SLA Status</dt>
                  <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)' }}>
                    {selected.sla.sla_status}
                    {selected.sla.due_date ? ` · Due ${new Date(selected.sla.due_date).toLocaleDateString()}` : ''}
                  </dd>
                </div>
              )}
            </dl>
            {selected.linked_incident && (
              <LinkedIncidentCard incident={selected.linked_incident} />
            )}
            <CitizenResolutionPanel
              grievance={selected}
              onUpdated={(updated) => {
                setSelected((prev) => (prev ? { ...prev, ...updated } : prev))
                refresh()
              }}
            />
            {selected.resolution_note && selected.status !== 'pending_citizen_confirmation' && (
              <div className="p-3" style={{ backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}>
                <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>Resolution Details</p>
                <p className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)' }}>{selected.resolution_note}</p>
              </div>
            )}
            {selected.progress_notes && selected.progress_notes.length > 0 && (
              <div>
                <p className="type-body-xs m-0 mb-2" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                  Progress History
                </p>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {selected.progress_notes.map((n, i) => (
                    <li key={i} className="p-2.5 type-body-xs" style={{ backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-xs)' }}>
                      <p className="m-0" style={{ color: 'var(--color-ink)' }}>{n.note}</p>
                      <p className="m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                        {new Date(n.created_at).toLocaleString()}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
