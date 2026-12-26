import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  FileText,
  Inbox,
  MapPin,
  MessageSquarePlus,
  RefreshCw,
  Settings,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, KpiCard, NumberTicker, PriorityBadge } from '../components'
import { useLanguage } from '../contexts/LanguageContext'
import { useDashboardSummary } from '../hooks/useDashboardSummary'
import { useSystemStatus } from '../hooks/useSystemStatus'
import { fetchSlaAlerts, type SlaAlertItem } from '../services/slaService'

export function HomePage() {
  const navigate = useNavigate()
  const { t } = useLanguage()
  const systemStatus = useSystemStatus()
  const summary = useDashboardSummary()
  const [slaAlerts, setSlaAlerts] = useState<SlaAlertItem[]>([])
  const [alertsLoading, setAlertsLoading] = useState(true)
  const [alertsError, setAlertsError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchSlaAlerts(1, 5, controller.signal)
      .then((res) => {
        setSlaAlerts(res.items)
        setAlertsError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setSlaAlerts([])
        setAlertsError(err instanceof Error ? err.message : 'Unable to load SLA alerts')
      })
      .finally(() => {
        if (!controller.signal.aborted) setAlertsLoading(false)
      })
    return () => controller.abort()
  }, [])

  const handleRefreshAll = () => {
    systemStatus.refresh()
    summary.refresh()
    setAlertsLoading(true)
    setAlertsError(null)
    fetchSlaAlerts(1, 5)
      .then((res) => setSlaAlerts(res.items))
      .catch((err: unknown) =>
        setAlertsError(err instanceof Error ? err.message : 'Unable to load SLA alerts'),
      )
      .finally(() => setAlertsLoading(false))
  }

  const connectionLabel =
    systemStatus.state === 'loading'
      ? 'Checking backend & database…'
      : !systemStatus.backendConnected
        ? 'Backend Unreachable'
        : systemStatus.databaseConnected
          ? `Backend Connected · MongoDB Connected (${systemStatus.databaseName})`
          : `Backend Connected · MongoDB Disconnected`

  const summaryData = summary.state === 'ready' ? summary.data : null
  const isLoading = summary.state === 'loading'

  return (
    <div className="flex flex-col" style={{ gap: 'var(--space-xxl)' }}>
      {/* Welcome Section */}
      <section
        aria-labelledby="welcome-heading"
        className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between"
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-hairline)',
          borderRadius: 'var(--radius-sm)',
          padding: 'var(--space-xl)',
        }}
      >
        <div style={{ maxWidth: '680px' }}>
          <p className="type-body-xs m-0 mb-2" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
            {t('overview.badge')}
          </p>

          <h2 id="welcome-heading" className="type-heading-xl">
            {t('overview.title')}
          </h2>
          <p className="type-body-md m-0 mt-2" style={{ color: 'var(--color-muted)' }}>
            {t('overview.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Button variant="primary" onClick={() => navigate('/app/intake')}>
            <MessageSquarePlus size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('overview.citizenIntake')}
          </Button>
          <Button variant="secondary" onClick={() => navigate('/app/settings')}>
            <Settings size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('overview.systemSettings')}
          </Button>
        </div>
      </section>

      {/* Real-time KPI Summary */}
      <section aria-labelledby="kpi-heading">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-4">
          <h2 id="kpi-heading" className="type-heading-sm">
            {t('overview.queueSummary')}
          </h2>

          <div className="flex flex-wrap items-center gap-3">
            <span
              className="inline-flex items-center gap-1.5 type-body-xs px-3 py-1"
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-full)',
                color: systemStatus.databaseConnected ? 'var(--color-ink)' : 'var(--color-muted)',
                fontWeight: 600,
              }}
            >
              <Database
                size={13}
                strokeWidth={1.75}
                aria-hidden="true"
                style={{
                  color: systemStatus.databaseConnected
                    ? 'var(--color-primary)'
                    : 'var(--color-muted)',
                }}
              />
              {connectionLabel}
            </span>

            <button
              type="button"
              onClick={handleRefreshAll}
              className="inline-flex items-center gap-1.5 type-body-xs px-3 py-1 cursor-pointer"
              style={{
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-full)',
                color: 'var(--color-body)',
              }}
            >
              <RefreshCw size={12} strokeWidth={1.75} aria-hidden="true" />
              {t('common.refresh')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label={t('dashboard.totalGrievances')}
            value={isLoading ? <span className="inline-block h-7 w-14 animate-pulse rounded bg-[var(--color-hairline)]" /> : summaryData ? <NumberTicker value={summaryData.total_grievances} /> : '—'}
            caption="Operational MongoDB records"
            delta="Live count"
            icon={FileText}
          />
          <KpiCard
            label={t('dashboard.pendingReview')}
            value={isLoading ? <span className="inline-block h-7 w-14 animate-pulse rounded bg-[var(--color-hairline)]" /> : summaryData ? <NumberTicker value={summaryData.pending_review} /> : '—'}
            caption="Submitted, triaged, in review, escalated"
            delta="Active queue"
            icon={Inbox}
          />
          <KpiCard
            label={t('dashboard.slaAtRisk')}
            value={isLoading ? <span className="inline-block h-7 w-14 animate-pulse rounded bg-[var(--color-hairline)]" /> : summaryData ? <NumberTicker value={summaryData.sla_at_risk} /> : '—'}
            caption="Elapsed category SLA days"
            delta="Basic SLA check"
            icon={AlertCircle}
          />
          <KpiCard
            label={t('dashboard.resolved')}
            value={isLoading ? <span className="inline-block h-7 w-14 animate-pulse rounded bg-[var(--color-hairline)]" /> : summaryData ? <NumberTicker value={summaryData.resolved} /> : '—'}
            caption="Resolved or closed grievances"
            delta="Completed"
            icon={CheckCircle2}
          />
        </div>
      </section>

      {/* Main Content Split: Recent Grievances + Operational Activity */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section
          aria-labelledby="recent-grievances-heading"
          className="xl:col-span-8 flex flex-col"
        >
          <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
            <div
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-6 py-5"
              style={{ borderBottom: '1px solid var(--color-hairline)' }}
            >
              <div>
                <h2 id="recent-grievances-heading" className="type-heading-sm">
                  {t('dashboard.recentGrievances')}
                </h2>
                <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                  {t('overview.recentGrievancesSubtitle')}
                </p>
              </div>
              <Button variant="secondary" onClick={() => navigate('/app/grievances')}>
                <span>{t('overview.viewAllGrievances')}</span>
                <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </div>

            {summary.state === 'loading' && (
              <div className="px-6 py-8 flex flex-col gap-3">
                <div className="h-4 w-full animate-pulse rounded bg-[var(--color-surface)]" />
                <div className="h-4 w-5/6 animate-pulse rounded bg-[var(--color-surface)]" />
                <div className="h-4 w-4/6 animate-pulse rounded bg-[var(--color-surface)]" />
                <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                  {t('overview.loadingGrievances')}
                </p>
              </div>
            )}

            {summary.state === 'error' && (
              <div className="px-6 py-12 text-center">
                <AlertCircle
                  size={26}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="mx-auto mb-3"
                  style={{ color: 'var(--color-muted)' }}
                />
                <p className="type-body-md m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {t('overview.loadError')}
                </p>
                <p className="type-body-sm m-0 mt-2 mx-auto" style={{ color: 'var(--color-muted)', maxWidth: '420px' }}>
                  {summary.error}
                </p>
                <div className="mt-4">
                  <Button variant="secondary" onClick={handleRefreshAll}>
                    {t('common.retry')}
                  </Button>
                </div>
              </div>
            )}

            {summaryData && summaryData.recent_grievances.length === 0 && (
              <div className="px-6 py-12 text-center">
                <Inbox
                  size={28}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="mx-auto mb-3"
                  style={{ color: 'var(--color-faint)' }}
                />
                <p className="type-body-md m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  No operational grievances submitted yet
                </p>
                <p
                  className="type-body-sm m-0 mt-2 mx-auto"
                  style={{ color: 'var(--color-muted)', maxWidth: '440px' }}
                >
                  MongoDB is connected ({summaryData.reference_counts.categories} categories,{' '}
                  {summaryData.reference_counts.department_directory} departments,{' '}
                  {summaryData.reference_counts.grievance_history} historical records). Submit a
                  complaint in Citizen Intake to see it here.
                </p>
                <div className="mt-5">
                  <Button variant="secondary" onClick={() => navigate('/app/intake')}>
                    Open Citizen Intake
                  </Button>
                </div>
              </div>
            )}

            {summaryData && summaryData.recent_grievances.length > 0 && (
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
                        Title & Category
                      </th>
                      <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                        Department
                      </th>
                      <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                        Priority
                      </th>
                      <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaryData.recent_grievances.map((item) => (
                      <tr
                        key={item.grievance_id}
                        style={{ borderBottom: '1px solid var(--color-hairline)' }}
                      >
                        <td className="px-6 py-4 align-top whitespace-nowrap">
                          <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                            {item.grievance_id}
                          </p>
                          <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                            {new Date(item.submission_date ?? item.created_at).toLocaleDateString()}
                          </p>
                        </td>
                        <td className="px-4 py-4 align-top" style={{ minWidth: '220px' }}>
                          <p className="type-body-sm m-0" style={{ color: 'var(--color-body)', fontWeight: 500 }}>
                            {item.title}
                          </p>
                          <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                            {item.category}
                          </p>
                        </td>
                        <td className="px-4 py-4 align-top whitespace-nowrap">
                          <span className="type-body-sm" style={{ color: 'var(--color-muted)' }}>
                            {item.assigned_department || 'Unassigned'}
                          </span>
                        </td>
                        <td className="px-4 py-4 align-top whitespace-nowrap">
                          <PriorityBadge priority={(item.priority ?? 'medium').toUpperCase()} />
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
            )}
          </Card>
        </section>

        <section
          aria-labelledby="sla-alerts-heading"
          className="xl:col-span-4 flex flex-col gap-6"
        >
          <Card surface="canvas">
            <div className="flex items-center justify-between mb-2">
              <h2 id="sla-alerts-heading" className="type-heading-sm">
                {t('overview.slaAlertsTitle')}
              </h2>
              <button
                type="button"
                onClick={() => navigate('/app/sla')}
                className="type-body-xs cursor-pointer"
                style={{
                  backgroundColor: 'transparent',
                  border: 'none',
                  color: 'var(--color-primary)',
                  fontWeight: 600,
                }}
              >
                {t('overview.viewSlaMonitoring')}
              </button>
            </div>
            <p className="type-body-xs m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
              {t('overview.slaAlertsSubtitle')}
            </p>

            {alertsLoading ? (
              <div className="flex flex-col gap-2 py-2">
                <div className="h-10 w-full animate-pulse rounded bg-[var(--color-surface)]" />
                <div className="h-10 w-full animate-pulse rounded bg-[var(--color-surface)]" />
              </div>
            ) : alertsError ? (
              <div
                className="py-4 px-4"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderRadius: 'var(--radius-xs)',
                }}
              >
                <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {alertsError}
                </p>
              </div>
            ) : slaAlerts.length === 0 ? (
              <div
                className="py-6 text-center"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderRadius: 'var(--radius-xs)',
                  padding: 'var(--space-lg)',
                }}
              >
                <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {t('overview.noSlaAlerts')}
                </p>
              </div>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {slaAlerts.map((al) => (
                  <li key={al.alert_id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/app/grievances?grievance_id=${encodeURIComponent(al.grievance_id)}`)}
                      className="w-full text-left flex items-start gap-2.5 p-2.5 cursor-pointer transition-colors"
                      style={{
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-hairline)',
                        borderRadius: 'var(--radius-xs)',
                      }}
                    >
                      <Clock size={15} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" style={{ color: 'var(--color-primary)' }} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="type-body-xs truncate" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                            {al.grievance_id} · {al.risk_classification}
                          </span>
                        </span>
                        <span className="block type-body-xs mt-0.5 truncate" style={{ color: 'var(--color-muted)' }}>
                          {al.explanation}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <h2 className="type-heading-sm mb-3">{t('overview.quickActions')}</h2>
            <div className="flex flex-col gap-2.5">
              <Button variant="secondary" onClick={() => navigate('/app/grievances')}>
                <FileText size={15} aria-hidden="true" />
                {t('sidebar.grievances')}
              </Button>
              <Button variant="secondary" onClick={() => navigate('/app/sla')}>
                <Clock size={15} aria-hidden="true" />
                {t('sidebar.slaMonitoring')}
              </Button>
              <Button variant="secondary" onClick={() => navigate('/app/gis')}>
                <MapPin size={15} aria-hidden="true" />
                {t('gis.navLabel')}
              </Button>
            </div>
          </Card>
        </section>
      </div>
    </div>
  )
}
