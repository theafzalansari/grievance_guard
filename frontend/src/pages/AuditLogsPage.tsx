import { ThemedSelect } from '../components/ThemedSelect'
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Eye,
  RefreshCw,
  ScrollText,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, Card, KpiCard, Modal, NumberTicker } from '../components'
import {
  fetchAuditEventById,
  fetchAuditLogs,
  fetchAuditSummary,
  type AuditActorType,
  type AuditEvent,
  type AuditFilters,
  type AuditLogListResponse,
  type AuditLogSummary,
} from '../services/auditService'

const ACTOR_TYPES: readonly (AuditActorType | '')[] = ['', 'AI_SYSTEM', 'system', 'officer', 'citizen']

export function AuditLogsPage() {
  const [searchParams] = useSearchParams()
  const initialEventId = searchParams.get('event_id')
  const [filters, setFilters] = useState<AuditFilters>({ page: 1, page_size: 15 })
  const [eventTypeInput, setEventTypeInput] = useState('')
  const [entityIdInput, setEntityIdInput] = useState('')
  const [summary, setSummary] = useState<AuditLogSummary | null>(null)
  const [logs, setLogs] = useState<AuditLogListResponse | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<AuditEvent | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setRefreshTick((t) => t + 1)
  }, [])

  // Debounce free-text filter inputs to avoid an API call per keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((prev) => {
        if (prev.event_type === eventTypeInput && prev.entity_id === entityIdInput) {
          return prev
        }
        return {
          ...prev,
          event_type: eventTypeInput,
          entity_id: entityIdInput,
          page: 1,
        }
      })
    }, 250)
    return () => clearTimeout(timer)
  }, [eventTypeInput, entityIdInput])

  // Fetch summary only on mount or explicit refresh
  useEffect(() => {
    const controller = new AbortController()
    fetchAuditSummary(controller.signal)
      .then((sumRes) => setSummary(sumRes))
      .catch(() => {
        // Table fetch handles primary error banner
      })
    return () => controller.abort()
  }, [refreshTick])

  useEffect(() => {
    const controller = new AbortController()

    fetchAuditLogs(filters, controller.signal)
      .then((logsRes) => {
        setLogs(logsRes)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load audit logs')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [filters, refreshTick])

  useEffect(() => {
    if (!initialEventId) return
    const controller = new AbortController()
    fetchAuditEventById(initialEventId, controller.signal)
      .then((detail) => setSelectedEvent(detail))
      .catch(() => {})
    return () => controller.abort()
  }, [initialEventId])

  const handleInspectEvent = async (eventId: string) => {
    try {
      const detail = await fetchAuditEventById(eventId)
      setSelectedEvent(detail)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load audit event details')
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="type-heading-sm">Audit Trail</h2>
          <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
            Append-only operational event log across submissions, policy checks, SLA escalations,
            and clustering.
          </p>
        </div>
        <Button variant="secondary" onClick={refresh}>
          <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {error && (
        <Card>
          <div className="flex items-center gap-2">
            <AlertCircle size={18} strokeWidth={1.75} style={{ color: 'var(--color-primary)' }} />
            <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)' }}>
              {error}
            </p>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label="Total Audit Events"
          value={loading ? '…' : summary ? <NumberTicker value={summary.total_events} /> : '—'}
          caption="Sanitized append-only records"
          delta="Live"
          icon={ScrollText}
        />
        <KpiCard
          label="Event Types"
          value={loading ? '…' : summary ? <NumberTicker value={Object.keys(summary.by_event_type).length} /> : '—'}
          caption="Distinct tracked operations"
          delta="Active"
          icon={ScrollText}
        />
        <KpiCard
          label="Latest Activity"
          value={
            loading
              ? '…'
              : summary?.latest_event_at
                ? new Date(summary.latest_event_at).toLocaleDateString()
                : 'None'
          }
          caption={
            summary?.latest_event_at
              ? new Date(summary.latest_event_at).toLocaleTimeString()
              : 'No events recorded'
          }
          delta="UTC"
          icon={ScrollText}
        />
      </div>

      {/* Filters */}
      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              Event Type
            </span>
            <input
              type="text"
              placeholder="e.g. GRIEVANCE_SUBMITTED"
              value={eventTypeInput}
              onChange={(e) => setEventTypeInput(e.target.value)}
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
              Actor Type
            </span>
            <ThemedSelect
              value={filters.actor_type ?? ''}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  actor_type: e.target.value as AuditActorType | '',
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
              {ACTOR_TYPES.map((at) => (
                <option key={at || 'all'} value={at}>
                  {at || 'All Actors'}
                </option>
              ))}
            </ThemedSelect>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              Entity ID
            </span>
            <input
              type="text"
              placeholder="e.g. GG-2026-000001"
              value={entityIdInput}
              onChange={(e) => setEntityIdInput(e.target.value)}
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

      {/* Audit Table */}
      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          className="flex items-center justify-between px-6 py-4"
          style={{ borderBottom: '1px solid var(--color-hairline)' }}
        >
          <h3 className="type-heading-sm">Audit Events</h3>
          {logs && (
            <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
              {logs.total} {logs.total === 1 ? 'event' : 'events'}
            </span>
          )}
        </div>

        {loading && (
          <div className="px-6 py-10 text-center">
            <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
              Loading audit trail…
            </p>
          </div>
        )}

        {!loading && logs && logs.items.length === 0 && (
          <div className="px-6 py-10 text-center">
            <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
              No audit events match the selected filters.
            </p>
          </div>
        )}

        {!loading && logs && logs.items.length > 0 && (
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
                      Event
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Actor
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Entity
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Timestamp
                    </th>
                    <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Details
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {logs.items.map((ev) => (
                    <tr key={ev.event_id} style={{ borderBottom: '1px solid var(--color-hairline)' }}>
                      <td className="px-6 py-3.5">
                        <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                          {ev.event_type}
                        </p>
                        <p className="type-body-xs m-0" style={{ color: 'var(--color-faint)' }}>
                          {ev.event_id}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 type-body-xs" style={{ color: 'var(--color-body)' }}>
                        {ev.actor_type}
                      </td>
                      <td className="px-4 py-3.5 type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                        {ev.entity_type} · {ev.entity_id}
                      </td>
                      <td className="px-4 py-3.5 type-body-xs whitespace-nowrap" style={{ color: 'var(--color-muted)' }}>
                        {new Date(ev.timestamp).toLocaleString()}
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleInspectEvent(ev.event_id)}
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
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {logs.total_pages > 1 && (
              <div
                className="flex items-center justify-between px-6 py-3"
                style={{ backgroundColor: 'var(--color-surface)' }}
              >
                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Page {logs.page} of {logs.total_pages}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    disabled={logs.page <= 1}
                    onClick={() => setFilters((p) => ({ ...p, page: logs.page - 1 }))}
                  >
                    <ChevronLeft size={15} strokeWidth={1.75} aria-hidden="true" />
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={logs.page >= logs.total_pages}
                    onClick={() => setFilters((p) => ({ ...p, page: logs.page + 1 }))}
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

      <Modal
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent?.event_type ?? 'Audit Event'}
        subtitle={
          selectedEvent
            ? `${selectedEvent.event_id} · ${new Date(selectedEvent.timestamp).toLocaleString()}`
            : undefined
        }
        ariaLabel="Audit event detail panel"
      >
        {selectedEvent && (
          <div className="flex flex-col gap-4">
            <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Audit Event ID
                </dt>
                <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {selectedEvent.event_id}
                </dd>
              </div>
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Actor
                </dt>
                <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {selectedEvent.actor_type}
                  {selectedEvent.actor_id ? ` (${selectedEvent.actor_id})` : ''}
                </dd>
              </div>
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Associated Entity
                </dt>
                <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {selectedEvent.entity_type} · {selectedEvent.entity_id}
                </dd>
              </div>
              <div>
                <dt className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Timestamp
                </dt>
                <dd className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)' }}>
                  {new Date(selectedEvent.timestamp).toLocaleString()}
                </dd>
              </div>
            </dl>

            <div>
              <p className="type-body-xs m-0 mb-1.5" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                Event Metadata (JSON)
              </p>
              <pre
                className="type-body-xs m-0 p-3.5 overflow-x-auto"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderRadius: 'var(--radius-xs)',
                  border: '1px solid var(--color-hairline)',
                  color: 'var(--color-body)',
                }}
              >
                {JSON.stringify(selectedEvent.metadata, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
