import { ThemedSelect } from '../components/ThemedSelect'
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button, Card, KpiCard, NumberTicker, PriorityBadge } from '../components'
import {
  fetchSlaAlerts,
  fetchSlaEscalations,
  fetchSlaGrievances,
  fetchSlaSummary,
  triggerSlaBatchEvaluation,
  type SlaAlertListResponse,
  type SlaEscalationListResponse,
  type SlaFilters,
  type SlaGrievanceListResponse,
  type SlaStatus,
  type SlaSummary,
} from '../services/slaService'
import { useLanguage } from '../contexts/LanguageContext'

const SLA_STATUSES: readonly (SlaStatus | '')[] = [
  '',
  'ON_TRACK',
  'AT_RISK',
  'BREACHED',
  'RESOLVED',
]
const PRIORITIES = ['', 'low', 'medium', 'high', 'critical'] as const

export function SlaMonitoringPage() {
  const { t } = useLanguage()
  const [filters, setFilters] = useState<SlaFilters>({ page: 1, page_size: 10 })
  const [summary, setSummary] = useState<SlaSummary | null>(null)
  const [grievances, setGrievances] = useState<SlaGrievanceListResponse | null>(null)
  const [escalations, setEscalations] = useState<SlaEscalationListResponse | null>(null)
  const [alerts, setAlerts] = useState<SlaAlertListResponse | null>(null)
  const [evaluating, setEvaluating] = useState(false)
  const [evalMessage, setEvalMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setRefreshTick((t) => t + 1)
  }, [])

  const handleRunPredictiveCheck = async () => {
    setEvaluating(true)
    setEvalMessage(null)
    try {
      const res = await triggerSlaBatchEvaluation()
      setEvalMessage(
        `Evaluated ${res.evaluated_count} active cases: ${res.alerts_created} new alerts, ${res.alerts_updated} updated.`,
      )
      refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to run predictive evaluation')
    } finally {
      setEvaluating(false)
    }
  }

  // Summary and escalations do not depend on table filters or alerts
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetchSlaSummary(controller.signal),
      fetchSlaEscalations(1, 10, controller.signal),
    ])
      .then(([sumRes, escRes]) => {
        setSummary(sumRes)
        setEscalations(escRes)
      })
      .catch(() => {
        // Primary error banner handled by table fetch
      })
    return () => controller.abort()
  }, [refreshTick])

  useEffect(() => {
    const controller = new AbortController()
    Promise.resolve(fetchSlaAlerts?.(1, 10, controller.signal))
      .then((alertRes) => {
        if (alertRes) setAlerts(alertRes)
      })
      .catch(() => {
        // Non-blocking proactive alerts panel
      })
    return () => controller.abort()
  }, [refreshTick])

  useEffect(() => {
    const controller = new AbortController()

    fetchSlaGrievances(filters, controller.signal)
      .then((grvRes) => {
        setGrievances(grvRes)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load SLA monitoring data')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [filters, refreshTick])

  const updateFilter = (patch: Partial<SlaFilters>) => {
    setLoading(true)
    setError(null)
    setFilters((prev) => ({ ...prev, ...patch, page: patch.page ?? 1 }))
  }

  return (
    <div className="flex flex-col gap-6">
      {/* KPI Summary */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="type-heading-sm">SLA Intelligence & Escalations</h2>
          <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
            Deadlines calculated from authoritative <code>grievance_categories.sla_days</code>
          </p>
        </div>
        <Button variant="secondary" onClick={refresh}>
          <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {error && (
        <Card>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle size={18} strokeWidth={1.75} style={{ color: 'var(--color-primary)' }} />
              <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)' }}>
                {error}
              </p>
            </div>
            <Button variant="secondary" onClick={refresh}>
              Retry
            </Button>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-6">
        <KpiCard
          label="Active Grievances"
          value={loading ? '…' : summary ? <NumberTicker value={summary.total_active} /> : '—'}
          caption="Open SLA queue"
          delta="Live"
          icon={Clock}
        />
        <KpiCard
          label="On Track"
          value={loading ? '…' : summary ? <NumberTicker value={summary.on_track} /> : '—'}
          caption="Within threshold"
          delta="Healthy"
          icon={CheckCircle2}
        />
        <KpiCard
          label="At Risk"
          value={loading ? '…' : summary ? <NumberTicker value={summary.at_risk} /> : '—'}
          caption="Approaching deadline"
          delta="Escalated"
          icon={AlertCircle}
        />
        <KpiCard
          label="Breached"
          value={loading ? '…' : summary ? <NumberTicker value={summary.breached} /> : '—'}
          caption="Past due date"
          delta="Overdue"
          icon={AlertCircle}
        />
        <KpiCard
          label="Resolved"
          value={loading ? '…' : summary ? <NumberTicker value={summary.resolved} /> : '—'}
          caption="Closed / resolved"
          delta="Complete"
          icon={CheckCircle2}
        />
        <KpiCard
          label="Compliance"
          value={
            loading ? (
              '…'
            ) : summary ? (
              <NumberTicker
                value={summary.compliance_percentage}
                decimals={Number.isInteger(summary.compliance_percentage) ? 0 : 1}
                suffix="%"
              />
            ) : (
              '—'
            )
          }
          caption="On-track + resolved"
          delta="Rate"
          icon={CheckCircle2}
        />
      </div>

      {/* Predictive Evaluation & Proactive Alerts */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="type-heading-sm m-0">{t('predictive.proactiveAlerts')}</h3>
            <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
              {alerts ? `${alerts.total} active predictive alerts` : 'Evaluate historical SLA risk across active cases'}
            </p>
          </div>
          <Button variant="secondary" disabled={evaluating} onClick={handleRunPredictiveCheck}>
            <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
            {evaluating ? 'Evaluating…' : t('predictive.runEvaluation')}
          </Button>
        </div>
        {evalMessage && (
          <p className="type-body-xs m-0 mt-3" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
            {evalMessage}
          </p>
        )}
        {alerts && alerts.items.length > 0 && (
          <div className="mt-4 flex flex-col gap-2">
            {alerts.items.slice(0, 5).map((al) => (
              <div
                key={al.alert_id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                style={{
                  borderRadius: 'var(--radius-xs)',
                  backgroundColor: 'var(--color-surface)',
                  border: '1px solid var(--color-hairline)',
                }}
              >
                <div>
                  <span className="type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                    {al.grievance_id} · {al.alert_tier}
                  </span>
                  <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                    {al.explanation}
                  </p>
                </div>
                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  {new Date(al.updated_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Filters */}
      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              SLA Status
            </span>
            <ThemedSelect
              value={filters.sla_status ?? ''}
              onChange={(e) => updateFilter({ sla_status: e.target.value as SlaStatus | '' })}
              className="px-3 type-body-sm"
              style={{
                minHeight: 'var(--target-min-height)',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--color-hairline)',
                backgroundColor: 'var(--color-canvas)',
                color: 'var(--color-ink)',
              }}
            >
              {SLA_STATUSES.map((st) => (
                <option key={st || 'all'} value={st}>
                  {st || 'All SLA Statuses'}
                </option>
              ))}
            </ThemedSelect>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="type-body-xs" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
              Department ID
            </span>
            <input
              type="text"
              placeholder="e.g. D002"
              value={filters.department_id ?? ''}
              onChange={(e) => updateFilter({ department_id: e.target.value })}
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
              Priority
            </span>
            <ThemedSelect
              value={filters.priority ?? ''}
              onChange={(e) => updateFilter({ priority: e.target.value })}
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
                <option
                  key={p || 'all'}
                  value={p}
                  data-dot-color={p === 'critical' ? '#dc2626' : p === 'high' ? '#ea580c' : p === 'medium' ? '#d97706' : p === 'low' ? '#059669' : undefined}
                >
                  {p ? p.toUpperCase() : 'All Priorities'}
                </option>
              ))}
            </ThemedSelect>
          </label>
        </div>
      </Card>

      {/* SLA Grievances Table */}
      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          className="flex items-center justify-between px-6 py-4"
          style={{ borderBottom: '1px solid var(--color-hairline)' }}
        >
          <h3 className="type-heading-sm">Grievance Deadlines</h3>
          {grievances && (
            <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
              {grievances.total} {grievances.total === 1 ? 'record' : 'records'}
            </span>
          )}
        </div>

        {loading && (
          <div className="px-6 py-10 text-center">
            <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
              Evaluating SLA deadlines…
            </p>
          </div>
        )}

        {!loading && grievances && grievances.items.length === 0 && (
          <div className="px-6 py-10 text-center">
            <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
              No grievances match the selected SLA filters.
            </p>
          </div>
        )}

        {!loading && grievances && grievances.items.length > 0 && (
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
                      Title & Department
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Due Date
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Remaining / Overdue
                    </th>
                    <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      SLA Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {grievances.items.map((item) => (
                    <tr key={item.grievance_id} style={{ borderBottom: '1px solid var(--color-hairline)' }}>
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                          {item.grievance_id}
                        </p>
                        <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                          {item.sla_days ? `${item.sla_days}d target` : 'No SLA policy'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="type-body-sm m-0" style={{ color: 'var(--color-body)', fontWeight: 500 }}>
                          {item.title}
                        </p>
                        <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                          {item.assigned_department || 'Unassigned'} {'\u00b7'} <PriorityBadge priority={item.priority.toUpperCase()} />
                          {typeof item.priority_score === 'number' ? ` (${item.priority_score}/125)` : ''}
                        </p>
                        {item.risk_explanation && (
                          <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                            {item.risk_explanation}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 type-body-xs whitespace-nowrap" style={{ color: 'var(--color-body)' }}>
                        <div>{item.due_date ? new Date(item.due_date).toLocaleString() : '—'}</div>
                        {item.predicted_completion_date && (
                          <div className="mt-1" style={{ color: 'var(--color-muted)' }}>
                            {t('predictive.predictedCompletion')}: {new Date(item.predicted_completion_date).toLocaleDateString()}
                          </div>
                        )}
                        {item.prediction_confidence && (
                          <div className="mt-0.5" style={{ color: 'var(--color-muted)' }}>
                            {t('predictive.confidence')}: {item.prediction_confidence.toUpperCase()} ({item.historical_sample_count ?? 0} cases)
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 type-body-xs whitespace-nowrap" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                        <div>
                          {item.sla_status === 'RESOLVED'
                            ? 'Resolved'
                            : item.sla_status === 'BREACHED'
                              ? `${item.overdue_hours}h overdue`
                              : `${item.remaining_hours}h remaining`}
                        </div>
                        {typeof item.predicted_remaining_hours === 'number' && item.sla_status !== 'RESOLVED' && (
                          <div className="mt-1 font-normal" style={{ color: 'var(--color-muted)' }}>
                            {t('predictive.remainingEst')}: {item.predicted_remaining_hours}h
                          </div>
                        )}
                        {item.latest_alert_at && (
                          <div className="mt-0.5 font-normal" style={{ color: 'var(--color-primary)' }}>
                            {t('predictive.latestAlert')}: {new Date(item.latest_alert_at).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <span
                          className="inline-block type-body-xs px-2.5 py-1"
                          style={{
                            borderRadius: 'var(--radius-full)',
                            backgroundColor: 'var(--color-surface)',
                            border: '1px solid var(--color-hairline)',
                            color:
                              item.sla_status === 'BREACHED' || item.sla_status === 'AT_RISK'
                                ? 'var(--color-primary)'
                                : 'var(--color-ink)',
                            fontWeight: 600,
                          }}
                        >
                          {item.sla_status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {grievances.total_pages > 1 && (
              <div
                className="flex items-center justify-between px-6 py-3"
                style={{ backgroundColor: 'var(--color-surface)' }}
              >
                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  Page {grievances.page} of {grievances.total_pages}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    disabled={grievances.page <= 1}
                    onClick={() => updateFilter({ page: grievances.page - 1 })}
                  >
                    <ChevronLeft size={15} strokeWidth={1.75} aria-hidden="true" />
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={grievances.page >= grievances.total_pages}
                    onClick={() => updateFilter({ page: grievances.page + 1 })}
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

      {/* Escalation History */}
      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          className="flex items-center justify-between px-6 py-4"
          style={{ borderBottom: '1px solid var(--color-hairline)' }}
        >
          <h3 className="type-heading-sm">Recorded Escalation Events</h3>
          {escalations && (
            <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
              {escalations.total} events
            </span>
          )}
        </div>

        {!loading && escalations && escalations.items.length === 0 && (
          <div className="px-6 py-8 text-center">
            <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
              No SLA escalations recorded yet.
            </p>
          </div>
        )}

        {!loading && escalations && escalations.items.length > 0 && (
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
                    Escalation ID
                  </th>
                  <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    Grievance
                  </th>
                  <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    Level
                  </th>
                  <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                    Recorded At
                  </th>
                </tr>
              </thead>
              <tbody>
                {escalations.items.map((esc) => (
                  <tr key={esc.escalation_id} style={{ borderBottom: '1px solid var(--color-hairline)' }}>
                    <td className="px-6 py-3 type-body-sm" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                      {esc.escalation_id}
                    </td>
                    <td className="px-4 py-3 type-body-sm" style={{ color: 'var(--color-body)' }}>
                      {esc.grievance_id}
                    </td>
                    <td className="px-4 py-3 type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                      {esc.escalation_level}
                    </td>
                    <td className="px-6 py-3 text-right type-body-xs" style={{ color: 'var(--color-muted)' }}>
                      {new Date(esc.created_at).toLocaleString()}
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
