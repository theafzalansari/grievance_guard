import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileText,
  Inbox,
  Layers,
  MessageSquarePlus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, KpiCard, NumberTicker, PriorityBadge } from '../components'
import { useLanguage } from '../contexts/LanguageContext'
import { PROJECT_ROADMAP } from '../data/roadmap'
import { useDashboardSummary } from '../hooks/useDashboardSummary'
import { useSystemStatus } from '../hooks/useSystemStatus'
import { fetchAuditLogs, type AuditEvent } from '../services/auditService'

const ACTIVITY_META: Record<string, { label: string; kind: 'submission' | 'ai' | 'sla' | 'cluster' | 'default' }> = {
  GRIEVANCE_SUBMITTED: { label: 'New citizen grievance submitted', kind: 'submission' },
  GRIEVANCE_UPDATED: { label: 'Grievance details updated', kind: 'submission' },
  GRIEVANCE_STATUS_CHANGED: { label: 'Officer updated grievance status', kind: 'submission' },
  AI_INTAKE_ANALYZED: { label: 'AI intake analysis completed', kind: 'ai' },
  POLICY_EVALUATED: { label: 'Deterministic policy rules evaluated', kind: 'ai' },
  SLA_ESCALATION_TRIGGERED: { label: 'SLA escalation threshold triggered', kind: 'sla' },
  CLUSTER_CREATED: { label: 'New incident cluster detected', kind: 'cluster' },
  CLUSTER_UPDATED: { label: 'Incident cluster status updated', kind: 'cluster' },
  CLUSTER_GRIEVANCE_ADDED: { label: 'Grievance linked to incident cluster', kind: 'cluster' },
}

function getActivityMeta(eventType: string) {
  return (
    ACTIVITY_META[eventType] ?? {
      label: eventType.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()),
      kind: 'default' as const,
    }
  )
}

function ActivityIcon({ kind }: { kind: 'submission' | 'ai' | 'sla' | 'cluster' | 'default' }) {
  const style = { color: 'var(--color-primary)', flexShrink: 0 } as const
  if (kind === 'ai') return <Sparkles size={15} strokeWidth={1.75} aria-hidden="true" style={style} />
  if (kind === 'sla') return <AlertTriangle size={15} strokeWidth={1.75} aria-hidden="true" style={style} />
  if (kind === 'cluster') return <Layers size={15} strokeWidth={1.75} aria-hidden="true" style={style} />
  if (kind === 'submission') return <ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" style={style} />
  return <Activity size={15} strokeWidth={1.75} aria-hidden="true" style={style} />
}

export function HomePage() {
  const navigate = useNavigate()
  const { t } = useLanguage()
  const systemStatus = useSystemStatus()
  const summary = useDashboardSummary()
  const [recentEvents, setRecentEvents] = useState<AuditEvent[]>([])
  const [activityLoading, setActivityLoading] = useState(true)
  const [activityError, setActivityError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchAuditLogs({ page: 1, page_size: 4 }, controller.signal)
      .then((res) => {
        setRecentEvents(res.items)
        setActivityError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setRecentEvents([])
        setActivityError(err instanceof Error ? err.message : 'Unable to load recent activity')
      })
      .finally(() => {
        if (!controller.signal.aborted) setActivityLoading(false)
      })
    return () => controller.abort()
  }, [])

  const handleRefreshAll = () => {
    systemStatus.refresh()
    summary.refresh()
    setActivityLoading(true)
    setActivityError(null)
    fetchAuditLogs({ page: 1, page_size: 4 })
      .then((res) => setRecentEvents(res.items))
      .catch((err: unknown) =>
        setActivityError(err instanceof Error ? err.message : 'Unable to load recent activity'),
      )
      .finally(() => setActivityLoading(false))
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
          aria-labelledby="activity-heading"
          className="xl:col-span-4 flex flex-col gap-6"
        >
          <Card surface="canvas">
            <div className="flex items-center justify-between mb-2">
              <h2 id="activity-heading" className="type-heading-sm">
                Operational Activity
              </h2>
              <button
                type="button"
                onClick={() => navigate('/app/audit-logs')}
                className="type-body-xs cursor-pointer"
                style={{
                  backgroundColor: 'transparent',
                  border: 'none',
                  color: 'var(--color-primary)',
                  fontWeight: 600,
                }}
              >
                View All
              </button>
            </div>
            <p className="type-body-xs m-0 mb-4" style={{ color: 'var(--color-muted)' }}>
              Recent audit-trail events
            </p>

            {activityLoading ? (
              <p className="type-body-xs m-0 py-4" style={{ color: 'var(--color-muted)' }}>
                Loading operational activity…
              </p>
            ) : activityError ? (
              <div
                className="py-4 px-4"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderRadius: 'var(--radius-xs)',
                }}
              >
                <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  Unable to load activity
                </p>
                <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                  {activityError}
                </p>
              </div>
            ) : recentEvents.length === 0 ? (
              <div
                className="py-6 text-center"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderRadius: 'var(--radius-xs)',
                  padding: 'var(--space-lg)',
                }}
              >
                <p className="type-body-sm m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  No activity events yet
                </p>
                <p className="type-body-xs m-0 mt-1.5" style={{ color: 'var(--color-muted)' }}>
                  Submissions, policy checks, SLA escalations, and clustering actions appear here.
                </p>
              </div>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {recentEvents.map((ev) => {
                  const meta = getActivityMeta(ev.event_type)
                  return (
                    <li key={ev.event_id}>
                      <button
                        type="button"
                        onClick={() => navigate(`/app/audit-logs?event_id=${encodeURIComponent(ev.event_id)}`)}
                        className="w-full text-left flex items-start gap-2.5 p-2.5 cursor-pointer transition-colors"
                        style={{
                          backgroundColor: 'var(--color-surface)',
                          border: '1px solid var(--color-hairline)',
                          borderRadius: 'var(--radius-xs)',
                        }}
                      >
                        <span className="mt-0.5">
                          <ActivityIcon kind={meta.kind} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="type-body-xs truncate" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                              {meta.label}
                            </span>
                            <span className="type-body-xs shrink-0" style={{ color: 'var(--color-faint)' }}>
                              {new Date(ev.timestamp).toLocaleTimeString()}
                            </span>
                          </span>
                          <span className="block type-body-xs mt-0.5 truncate" style={{ color: 'var(--color-muted)' }}>
                            {ev.entity_type} · {ev.entity_id} · {ev.actor_type}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="type-heading-sm">Platform Milestones</h2>
              <span
                className="type-body-xs px-2.5 py-0.5"
                style={{
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'var(--color-canvas)',
                  border: '1px solid var(--color-hairline)',
                  color: 'var(--color-primary)',
                  fontWeight: 600,
                }}
              >
                {PROJECT_ROADMAP.filter((p) => p.status === 'COMPLETED').length}/{PROJECT_ROADMAP.length} Complete
              </span>
            </div>
            <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
              {PROJECT_ROADMAP.map((phase) => (
                <li
                  key={phase.phase}
                  className="flex items-start gap-2.5 pb-2.5"
                  style={{ borderBottom: '1px solid var(--color-hairline)' }}
                >
                  <CheckCircle2
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0"
                    style={{
                      color:
                        phase.status === 'COMPLETED'
                          ? 'var(--color-primary)'
                          : 'var(--color-muted)',
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                        Phase {phase.phase}: {phase.title}
                      </span>
                    </div>
                    <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                      {phase.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </section>
      </div>
    </div>
  )
}
