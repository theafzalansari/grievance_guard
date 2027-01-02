import { RecordIdentity } from '../components/RecordIdentity'
import { ThemedSelect } from '../components/ThemedSelect'
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Layers,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button, Card, KpiCard, Modal, NumberTicker, StatusBadge } from '../components'
import {
  fetchClusterById,
  fetchClusters,
  runClusterDetection,
  updateClusterStatus,
  type ClusterFilters,
  type ClusterStatus,
  type IncidentCluster,
  type IncidentClusterListResponse,
} from '../services/clusterService'

const CLUSTER_STATUSES: readonly (ClusterStatus | '')[] = [
  '',
  'active',
  'monitoring',
  'resolved',
  'archived',
]

export function IncidentClustersPage() {
  const [filters, setFilters] = useState<ClusterFilters>({ page: 1, page_size: 10 })
  const [data, setData] = useState<IncidentClusterListResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [detecting, setDetecting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detectBanner, setDetectBanner] = useState<string | null>(null)
  const [selectedCluster, setSelectedCluster] = useState<IncidentCluster | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setRefreshTick((t) => t + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    fetchClusters(filters, controller.signal)
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load incident clusters')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [filters, refreshTick])

  const handleRunDetection = async () => {
    setDetecting(true)
    setDetectBanner(null)
    setError(null)
    try {
      const res = await runClusterDetection()
      setDetectBanner(
        `Evaluated ${res.evaluated_grievances} grievances: ${res.clusters_created} clusters created, ${res.clusters_updated} updated.`,
      )
      refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Cluster detection failed')
    } finally {
      setDetecting(false)
    }
  }

  const handleInspectCluster = async (clusterId: string) => {
    try {
      const detail = await fetchClusterById(clusterId)
      setSelectedCluster(detail)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load cluster details')
    }
  }

  const handleStatusChange = async (clusterId: string, nextStatus: ClusterStatus) => {
    try {
      const updated = await updateClusterStatus(clusterId, nextStatus)
      setSelectedCluster(updated)
      refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update cluster status')
    }
  }

  const activeCount =
    data?.items.filter((c) => c.status === 'active' || c.status === 'monitoring').length ?? 0

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="type-heading-sm">Incident Clustering & Duplicate Review</h2>
          <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
            Multi-factor grouping using semantic similarity, category, location, and time proximity.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" disabled={detecting} onClick={handleRunDetection}>
            <Sparkles size={15} strokeWidth={1.75} aria-hidden="true" />
            {detecting ? 'Detecting…' : 'Run Cluster Detection'}
          </Button>
          <Button variant="secondary" onClick={refresh}>
            <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {detectBanner && (
        <Card>
          <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 500 }}>
            {detectBanner}
          </p>
        </Card>
      )}

      {error && (
        <Card>
          <div className="flex items-center gap-2">
            <AlertCircle size={18} strokeWidth={1.75} style={{ color: 'var(--color-primary)' }} />
            <p className="gg-state" data-state="error" role="alert">{error} <button type="button" className="ml-2 underline" onClick={refresh}>Retry</button></p>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <KpiCard
          label="Total Clusters"
          value={loading ? '…' : data ? <NumberTicker value={data.total} /> : '—'}
          caption="MongoDB incident_clusters"
          delta="Live"
          icon={Layers}
        />
        <KpiCard
          label="Active Incidents"
          value={loading ? '…' : <NumberTicker value={activeCount} />}
          caption="Active or monitoring on current page"
          delta="Advisory"
          icon={AlertCircle}
        />
      </div>

      {/* Filters */}
      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              Search Cluster ID
            </span>
            <input
              type="text"
              placeholder="e.g. CLU-2026-"
              value={filters.search ?? ''}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, search: e.target.value, page: 1 }))
              }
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
              value={filters.status ?? ''}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  status: e.target.value as ClusterStatus | '',
                  page: 1,
                }))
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
              {CLUSTER_STATUSES.map((st) => (
                <option key={st || 'all'} value={st}>
                  {st || 'All Statuses'}
                </option>
              ))}
            </ThemedSelect>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              District
            </span>
            <input
              type="text"
              placeholder="Filter district"
              value={filters.district ?? ''}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, district: e.target.value, page: 1 }))
              }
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
      </Card>

      {/* Clusters Table */}
      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          className="flex items-center justify-between px-6 py-4"
          style={{ borderBottom: '1px solid var(--color-hairline)' }}
        >
          <h3 className="type-heading-sm">Incident Clusters</h3>
          {data && (
            <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
              {data.total} {data.total === 1 ? 'cluster' : 'clusters'}
            </span>
          )}
        </div>

        {loading && (
          <div className="px-6 py-10 text-center">
            <p className="gg-state" data-state="loading" role="status">Loading incident clusters…</p>
          </div>
        )}

        {!loading && data && data.items.length === 0 && (
          <div className="px-6 py-10 text-center">
            <p className="type-body-md m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              No incident clusters formed yet
            </p>
            <p className="type-body-sm m-0 mt-1.5" style={{ color: 'var(--color-muted)' }}>
              Clusters are created only when multiple grievances share category, location, time
              proximity, and semantic similarity.
            </p>
          </div>
        )}

        {!loading && data && data.items.length > 0 && (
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
                      Cluster ID
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Incident & Location
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Grievances
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Similarity
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Status
                    </th>
                    <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Inspect
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr key={item.cluster_id} style={{ borderBottom: '1px solid var(--color-hairline)' }}>
                      <td className="px-6 py-3.5 type-body-sm whitespace-nowrap" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                        <RecordIdentity kind="incident" title={item.cluster_id} />
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="type-body-sm m-0" style={{ color: 'var(--color-body)', fontWeight: 500 }}>
                          {item.title}
                        </p>
                        <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                          {item.category} · {item.location.district}
                          {item.location.taluka ? ` / ${item.location.taluka}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 type-body-sm" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                        {item.grievance_count}
                      </td>
                      <td className="px-4 py-3.5 type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                        {Math.round(item.average_similarity * 100)}%
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleInspectCluster(item.cluster_id)}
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

            {data.total_pages > 1 && (
              <div
                className="flex items-center justify-between px-6 py-3"
                style={{ backgroundColor: 'var(--color-surface)' }}
              >
                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Page {data.page} of {data.total_pages}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    disabled={data.page <= 1}
                    onClick={() => setFilters((p) => ({ ...p, page: data.page - 1 }))}
                  >
                    <ChevronLeft size={15} strokeWidth={1.75} aria-hidden="true" />
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={data.page >= data.total_pages}
                    onClick={() => setFilters((p) => ({ ...p, page: data.page + 1 }))}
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

      {/* Cluster Detail Modal */}
      <Modal
        open={Boolean(selectedCluster)}
        onClose={() => setSelectedCluster(null)}
        title={selectedCluster ? `Cluster · ${selectedCluster.cluster_id}` : 'Cluster Details'}
        subtitle={selectedCluster?.title}
        ariaLabel="Cluster detail panel"
      >
        {selectedCluster && (
          <div className="flex flex-col gap-5">
            <p className="type-body-sm m-0" style={{ color: 'var(--color-body)' }}>
              {selectedCluster.summary}
            </p>

            <dl
              className="m-0 grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2"
              style={{ borderTop: '1px solid var(--color-hairline)' }}
            >
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Category
                </dt>
                <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {selectedCluster.category}
                </dd>
              </div>
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  District &amp; Location
                </dt>
                <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {selectedCluster.location.district}
                  {selectedCluster.location.taluka ? ` / ${selectedCluster.location.taluka}` : ''}
                  {selectedCluster.location.village_or_city
                    ? ` · ${selectedCluster.location.village_or_city}`
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Associated Grievances
                </dt>
                <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {selectedCluster.grievance_count}
                </dd>
              </div>
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Similarity Score
                </dt>
                <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {Math.round(selectedCluster.average_similarity * 100)}%
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center gap-2 pt-3" style={{ borderTop: '1px solid var(--color-hairline)' }}>
              <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Update Status:
              </span>
              {(['active', 'monitoring', 'resolved', 'archived'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => handleStatusChange(selectedCluster.cluster_id, st)}
                  className="type-body-xs px-3 py-1 cursor-pointer"
                  style={{
                    borderRadius: 'var(--radius-full)',
                    backgroundColor:
                      selectedCluster.status === st ? 'var(--color-primary)' : 'var(--color-surface)',
                    color:
                      selectedCluster.status === st ? 'var(--color-on-primary)' : 'var(--color-ink)',
                    border: '1px solid var(--color-hairline)',
                    fontWeight: 600,
                  }}
                >
                  {st}
                </button>
              ))}
            </div>

            <div>
              <p className="type-body-xs m-0 mb-2" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Related Grievance IDs ({selectedCluster.grievance_ids.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {selectedCluster.grievance_ids.map((gid) => (
                  <span
                    key={gid}
                    className="type-body-xs px-3 py-1"
                    style={{
                      borderRadius: 'var(--radius-full)',
                      backgroundColor: 'var(--color-surface)',
                      border: '1px solid var(--color-hairline)',
                      color: 'var(--color-ink)',
                      fontWeight: 600,
                    }}
                  >
                    {gid}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
