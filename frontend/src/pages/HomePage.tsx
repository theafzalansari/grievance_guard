import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileText,
  Inbox,
  MessageSquarePlus,
  RefreshCw,
  Settings,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, KpiCard } from '../components'
import { PROJECT_ROADMAP } from '../data/roadmap'
import { useDashboardSummary } from '../hooks/useDashboardSummary'
import { useSystemStatus } from '../hooks/useSystemStatus'
import { fetchAuditLogs, type AuditEvent } from '../services/auditService'

export function HomePage() {
  const navigate = useNavigate()
  const systemStatus = useSystemStatus()
  const summary = useDashboardSummary()
  const [recentEvents, setRecentEvents] = useState<AuditEvent[]>([])

  useEffect(() => {
    const controller = new AbortController()
    fetchAuditLogs({ page: 1, page_size: 4 }, controller.signal)
      .then((res) => setRecentEvents(res.items))
      .catch(() => {
        if (!controller.signal.aborted) setRecentEvents([])
      })
    return () => controller.abort()
  }, [])

  const handleRefreshAll = () => {
    systemStatus.refresh()
    summary.refresh()
    fetchAuditLogs({ page: 1, page_size: 4 })
      .then((res) => setRecentEvents(res.items))
      .catch(() => {})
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
            Marathi · Hindi · English · AI Intake, Policy, SLA &amp; Audit Active
          </p>

          <h2 id="welcome-heading" className="type-heading-xl">
            Officer Redressal Workspace
          </h2>
          <p className="type-body-md m-0 mt-2" style={{ color: 'var(--color-muted)' }}>
            Monitor live citizen grievance queues, review Gemini-structured submissions, and
            oversee cases flagged by deterministic policy rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Button variant="primary" onClick={() => navigate('/app/intake')}>
            <MessageSquarePlus size={16} strokeWidth={1.75} aria-hidden="true" />
            Citizen Intake
          </Button>
          <Button variant="secondary" onClick={() => navigate('/app/settings')}>
            <Settings size={16} strokeWidth={1.75} aria-hidden="true" />
            System Settings
          </Button>
        </div>
      </section>

      {/* Real-time KPI Summary */}
      <section aria-labelledby="kpi-heading">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-4">
          <h2 id="kpi-heading" className="type-heading-sm">
            Redressal Queue Summary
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
              Refresh
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Total Grievances"
            value={isLoading ? '…' : summaryData ? String(summaryData.total_grievances) : '—'}
            caption="Operational MongoDB records"
            delta="Live count"
            icon={FileText}
          />
          <KpiCard
            label="Pending Review"
            value={isLoading ? '…' : summaryData ? String(summaryData.pending_review) : '—'}
            caption="Submitted, triaged, in review, escalated"
            delta="Active queue"
            icon={Inbox}
          />
          <KpiCard
            label="SLA At Risk"
            value={isLoading ? '…' : summaryData ? String(summaryData.sla_at_risk) : '—'}
            caption="Elapsed category SLA days"
            delta="Basic SLA check"
            icon={AlertCircle}
          />
          <KpiCard
            label="Resolved"
            value={isLoading ? '…' : summaryData ? String(summaryData.resolved) : '—'}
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
                  Recent Grievances
                </h2>
                <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                  Latest citizen submissions from MongoDB
                </p>
              </div>
              <Button variant="secondary" onClick={() => navigate('/app/grievances')}>
                <span>View All Grievances</span>
                <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </div>

            {summary.state === 'loading' && (
              <div className="px-6 py-12 text-center">
                <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
                  Loading recent grievances…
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
                  Unable to load dashboard summary
                </p>
                <p className="type-body-sm m-0 mt-2 mx-auto" style={{ color: 'var(--color-muted)', maxWidth: '420px' }}>
                  {summary.error}
                </p>
                <div className="mt-4">
                  <Button variant="secondary" onClick={handleRefreshAll}>
                    Retry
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
                          <span className="type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                            {(item.priority ?? 'medium').toUpperCase()}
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

            {recentEvents.length === 0 ? (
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
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {recentEvents.map((ev) => (
                  <li
                    key={ev.event_id}
                    className="pb-2.5"
                    style={{ borderBottom: '1px solid var(--color-hairline)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                        {ev.event_type}
                      </span>
                      <span className="type-body-xs" style={{ color: 'var(--color-faint)' }}>
                        {new Date(ev.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                      {ev.entity_type} · {ev.entity_id} ({ev.actor_type})
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <h2 className="type-heading-sm mb-3">Platform Milestones</h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {PROJECT_ROADMAP.map((phase) => (
                <li
                  key={phase.phase}
                  className="flex items-center justify-between gap-2 type-body-xs"
                >
                  <span style={{ color: 'var(--color-body)' }}>
                    Phase {phase.phase}: {phase.title}
                  </span>
                  <span
                    className="shrink-0 px-2 py-0.5"
                    style={{
                      borderRadius: 'var(--radius-full)',
                      backgroundColor: 'var(--color-canvas)',
                      border: '1px solid var(--color-hairline)',
                      color:
                        phase.status === 'COMPLETED'
                          ? 'var(--color-primary)'
                          : 'var(--color-muted)',
                      fontWeight: 600,
                    }}
                  >
                    {phase.status}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      </div>
    </div>
  )
}
