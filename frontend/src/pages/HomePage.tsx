import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Inbox,
  MessageSquarePlus,
  Settings,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, KpiCard } from '../components'

const EMPTY_KPI_PLACEHOLDERS = [
  {
    id: 'total-grievances',
    label: 'Total Grievances',
    value: '—',
    caption: 'Awaiting database connection',
    delta: 'Phase 2',
    icon: FileText,
  },
  {
    id: 'pending-review',
    label: 'Pending Review',
    value: '—',
    caption: 'No complaints in queue',
    delta: 'Phase 2',
    icon: Inbox,
  },
  {
    id: 'sla-at-risk',
    label: 'SLA At Risk',
    value: '—',
    caption: 'SLA monitoring inactive',
    delta: 'Phase 4',
    icon: AlertCircle,
  },
  {
    id: 'resolved',
    label: 'Resolved',
    value: '—',
    caption: 'No closed records yet',
    delta: 'Phase 2',
    icon: CheckCircle2,
  },
] as const

export function HomePage() {
  const navigate = useNavigate()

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
          <p className="type-body-xs m-0 mb-2" style={{ color: 'var(--color-muted)', fontWeight: 600 }}>
            Marathi · Hindi · English
          </p>

          <h2 id="welcome-heading" className="type-heading-xl">
            Officer Redressal Workspace
          </h2>
          <p className="type-body-md m-0 mt-2" style={{ color: 'var(--color-muted)' }}>
            Manage citizen grievance intake, review policy-validated routing recommendations, and
            oversee escalations requiring human officer intervention.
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

      {/* KPI Placeholders */}
      <section aria-labelledby="kpi-heading">
        <div className="flex items-center justify-between mb-4">
          <h2 id="kpi-heading" className="type-heading-sm">
            Redressal Queue Summary
          </h2>
          <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
            No database connected yet
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {EMPTY_KPI_PLACEHOLDERS.map((metric) => (
            <KpiCard
              key={metric.id}
              label={metric.label}
              value={metric.value}
              caption={metric.caption}
              delta={metric.delta}
              icon={metric.icon}
            />
          ))}
        </div>
      </section>

      {/* Main Content Split: Empty Recent Grievances + Empty Operational Activity */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section
          aria-labelledby="recent-grievances-heading"
          className="xl:col-span-8 flex flex-col"
        >
          <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
            <div
              className="px-6 py-5"
              style={{ borderBottom: '1px solid var(--color-hairline)' }}
            >
              <h2 id="recent-grievances-heading" className="type-heading-sm">
                Recent Grievances
              </h2>
              <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                Structured multilingual submissions and routing status
              </p>
            </div>

            <div className="px-6 py-12 text-center">
              <Inbox
                size={28}
                strokeWidth={1.5}
                aria-hidden="true"
                className="mx-auto mb-3"
                style={{ color: 'var(--color-faint)' }}
              />
              <p
                className="type-body-md m-0"
                style={{ color: 'var(--color-ink)', fontWeight: 600 }}
              >
                No grievances recorded yet
              </p>
              <p
                className="type-body-sm m-0 mt-2 mx-auto"
                style={{ color: 'var(--color-muted)', maxWidth: '420px' }}
              >
                Live grievance records will appear here once MongoDB Atlas persistence and Citizen
                Intake endpoints are connected in Phase 2.
              </p>
              <div className="mt-5">
                <Button variant="secondary" onClick={() => navigate('/app/intake')}>
                  Open Citizen Intake
                </Button>
              </div>
            </div>
          </Card>
        </section>

        <section
          aria-labelledby="activity-heading"
          className="xl:col-span-4 flex flex-col"
        >
          <Card surface="canvas" className="h-full">
            <h2 id="activity-heading" className="type-heading-sm mb-2">
              Operational Activity
            </h2>
            <p className="type-body-xs m-0 mb-6" style={{ color: 'var(--color-muted)' }}>
              Deterministic policy evaluations and officer actions
            </p>

            <div
              className="py-8 text-center"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderRadius: 'var(--radius-xs)',
                padding: 'var(--space-lg)',
              }}
            >
              <p
                className="type-body-sm m-0"
                style={{ color: 'var(--color-ink)', fontWeight: 600 }}
              >
                No activity events yet
              </p>
              <p className="type-body-xs m-0 mt-1.5" style={{ color: 'var(--color-muted)' }}>
                Policy checks, vector precedent matches, and human escalations will be logged here.
              </p>
            </div>
          </Card>
        </section>
      </div>
    </div>
  )
}
