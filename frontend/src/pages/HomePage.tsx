import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Inbox,
  MessageSquarePlus,
  RefreshCw,
} from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, KpiCard } from '../components'
import {
  DEMO_KPI_METRICS,
  DEMO_OPERATIONAL_ACTIVITY,
  DEMO_RECENT_GRIEVANCES,
  type DemoGrievanceRow,
} from '../data/demoDashboardData'
import { useHealthCheck } from '../hooks/useHealthCheck'

const KPI_ICONS = {
  'total-grievances': FileText,
  'pending-review': Inbox,
  'sla-at-risk': AlertCircle,
  resolved: CheckCircle2,
} as const

type LanguageFilter = 'All' | DemoGrievanceRow['language']
const LANGUAGE_FILTERS: readonly LanguageFilter[] = ['All', 'Marathi', 'Hindi', 'English']

export function HomePage() {
  const navigate = useNavigate()
  const health = useHealthCheck()
  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>('All')

  const filteredGrievances =
    languageFilter === 'All'
      ? DEMO_RECENT_GRIEVANCES
      : DEMO_RECENT_GRIEVANCES.filter((row) => row.language === languageFilter)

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
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span
              className="type-body-xs px-2.5 py-0.5"
              style={{
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-full)',
                color: 'var(--color-ink)',
                fontWeight: 600,
              }}
            >
              DEMO WORKSPACE
            </span>
            <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
              Marathi · Hindi · English
            </span>
          </div>

          <h2 id="welcome-heading" className="type-heading-xl">
            Welcome back, Officer
          </h2>
          <p
            className="type-body-md m-0 mt-2"
            style={{ color: 'var(--color-muted)' }}
          >
            Monitor multilingual citizen complaints, inspect deterministic policy routing, and
            track SLA queues. Metrics and records below are clearly marked demonstration data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Button variant="primary" onClick={() => navigate('/intake')}>
            <MessageSquarePlus size={16} strokeWidth={1.75} aria-hidden="true" />
            Citizen Intake
          </Button>
          <Button variant="secondary" onClick={health.refresh}>
            <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
            Check API Health
          </Button>
        </div>
      </section>

      {/* KPI Cards */}
      <section aria-labelledby="kpi-heading">
        <div className="flex items-center justify-between mb-4">
          <h2 id="kpi-heading" className="type-heading-sm">
            Redressal Queue Summary
          </h2>
          <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
            DEMO DATA · Static Placeholder
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {DEMO_KPI_METRICS.map((metric) => {
            const Icon = KPI_ICONS[metric.id as keyof typeof KPI_ICONS] ?? FileText
            return (
              <KpiCard
                key={metric.id}
                label={metric.label}
                value={metric.value}
                caption={metric.caption}
                delta={metric.delta}
                icon={Icon}
              />
            )
          })}
        </div>
      </section>

      {/* Main Content Split: Recent Grievances Table + Operational Activity & API Health */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Recent Grievances Table */}
        <section
          aria-labelledby="recent-grievances-heading"
          className="xl:col-span-8 flex flex-col"
        >
          <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
            <div
              className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-6 py-5"
              style={{ borderBottom: '1px solid var(--color-hairline)' }}
            >
              <div>
                <div className="flex items-center gap-2">
                  <h2 id="recent-grievances-heading" className="type-heading-sm">
                    Recent Grievances
                  </h2>
                  <span
                    className="type-body-xs px-2 py-0.5"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      border: '1px solid var(--color-hairline)',
                      borderRadius: 'var(--radius-full)',
                      color: 'var(--color-muted)',
                      fontWeight: 600,
                    }}
                  >
                    DEMO
                  </span>
                </div>
                <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                  Sample multilingual submissions showing routing stage and SLA window
                </p>
              </div>

              {/* Language Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by language">
                {LANGUAGE_FILTERS.map((lang) => {
                  const active = languageFilter === lang
                  return (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setLanguageFilter(lang)}
                      className="px-3 py-1.5 cursor-pointer"
                      style={{
                        minHeight: '34px',
                        borderRadius: 'var(--radius-full)',
                        backgroundColor: active
                          ? 'var(--color-primary)'
                          : 'var(--color-surface)',
                        color: active ? 'var(--color-on-primary)' : 'var(--color-body)',
                        border: active
                          ? '1px solid var(--color-primary)'
                          : '1px solid var(--color-hairline)',
                        fontSize: 'var(--text-body-xs-size)',
                        fontWeight: 600,
                      }}
                    >
                      {lang}
                    </button>
                  )
                })}
              </div>
            </div>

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
                      Case ID
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Complaint Summary
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Department
                    </th>
                    <th className="type-body-xs px-4 py-3" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      SLA
                    </th>
                    <th className="type-body-xs px-6 py-3 text-right" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
                      Routing
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredGrievances.map((row) => (
                    <tr
                      key={row.id}
                      style={{ borderBottom: '1px solid var(--color-hairline)' }}
                    >
                      <td className="px-6 py-4 align-top whitespace-nowrap">
                        <p
                          className="type-body-sm m-0"
                          style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                        >
                          {row.id}
                        </p>
                        <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                          {row.language} · {row.channel}
                        </p>
                      </td>
                      <td className="px-4 py-4 align-top" style={{ minWidth: '240px' }}>
                        <p className="type-body-sm m-0" style={{ color: 'var(--color-body)' }}>
                          {row.summary}
                        </p>
                        <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-faint)' }}>
                          {row.submittedAt}
                        </p>
                      </td>
                      <td className="px-4 py-4 align-top whitespace-nowrap">
                        <span className="type-body-sm" style={{ color: 'var(--color-body)' }}>
                          {row.department}
                        </span>
                      </td>
                      <td className="px-4 py-4 align-top whitespace-nowrap">
                        <span
                          className="inline-flex items-center gap-1.5 type-body-xs"
                          style={{ color: 'var(--color-muted)', fontWeight: 600 }}
                        >
                          <Clock size={13} strokeWidth={1.75} aria-hidden="true" />
                          {row.slaRemaining}
                        </span>
                      </td>
                      <td className="px-6 py-4 align-top text-right whitespace-nowrap">
                        <span
                          className="inline-block type-body-xs px-2.5 py-1"
                          style={{
                            borderRadius: 'var(--radius-full)',
                            backgroundColor: 'var(--color-surface)',
                            border: '1px solid var(--color-hairline)',
                            color:
                              row.routingStage === 'Officer Review' ||
                              row.routingStage === 'Policy Hold'
                                ? 'var(--color-primary)'
                                : 'var(--color-ink)',
                            fontWeight: 600,
                          }}
                        >
                          {row.routingStage}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </section>

        {/* Right Column: Live Backend Health + Operational Activity */}
        <div className="xl:col-span-4 flex flex-col gap-6">
          {/* Live Backend Health Card */}
          <section aria-labelledby="service-health-heading">
            <Card>
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-2">
                  <Activity
                    size={18}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    style={{ color: 'var(--color-primary)' }}
                  />
                  <h2 id="service-health-heading" className="type-heading-sm">
                    Backend Service
                  </h2>
                </div>
                <span
                  className="type-body-xs px-2 py-0.5"
                  style={{
                    backgroundColor: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                    borderRadius: 'var(--radius-full)',
                    color: 'var(--color-ink)',
                    fontWeight: 600,
                  }}
                >
                  LIVE
                </span>
              </div>

              {health.state === 'loading' && (
                <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
                  Checking FastAPI endpoint (/api/v1/health)…
                </p>
              )}

              {health.state === 'ready' && (
                <div className="flex flex-col gap-1.5">
                  <p
                    className="type-body-md m-0"
                    style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                  >
                    {health.data.service} · {health.data.status.toUpperCase()}
                  </p>
                  <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                    Version {health.data.version} · {health.data.environment}
                  </p>
                  <p className="type-body-xs m-0" style={{ color: 'var(--color-faint)' }}>
                    Last checked: {new Date(health.data.timestamp).toLocaleTimeString()}
                  </p>
                </div>
              )}

              {health.state === 'error' && (
                <div className="flex flex-col gap-1">
                  <p
                    className="type-body-sm m-0"
                    style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                  >
                    FastAPI service unreachable
                  </p>
                  <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                    {health.error}
                  </p>
                </div>
              )}
            </Card>
          </section>

          {/* Operational Activity */}
          <section aria-labelledby="activity-heading">
            <Card surface="canvas">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h2 id="activity-heading" className="type-heading-sm">
                  Operational Activity
                </h2>
                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  DEMO
                </span>
              </div>

              <ul className="m-0 flex list-none flex-col gap-4 p-0">
                {DEMO_OPERATIONAL_ACTIVITY.map((item, idx) => (
                  <li
                    key={item.id}
                    style={{
                      paddingBottom:
                        idx < DEMO_OPERATIONAL_ACTIVITY.length - 1 ? 'var(--space-sm)' : 0,
                      borderBottom:
                        idx < DEMO_OPERATIONAL_ACTIVITY.length - 1
                          ? '1px solid var(--color-hairline)'
                          : 'none',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="type-body-xs"
                        style={{ color: 'var(--color-primary)', fontWeight: 600 }}
                      >
                        {item.category}
                      </span>
                      <span className="type-body-xs" style={{ color: 'var(--color-faint)' }}>
                        {item.timestamp}
                      </span>
                    </div>
                    <p
                      className="type-body-sm m-0 mt-1"
                      style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                    >
                      {item.title}
                    </p>
                    <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                      {item.detail}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        </div>
      </div>
    </div>
  )
}
