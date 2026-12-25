import { Bell, CheckCircle2, Clock, FileText, Inbox, MessageSquarePlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, CitizenBannerCarousel, KpiCard, NumberTicker } from '../../components'
import { fetchCitizenOverview, type CitizenOverviewResponse } from '../../services/roleWorkspaceService'

export function CitizenOverviewPage() {
  const navigate = useNavigate()
  const [data, setData] = useState<CitizenOverviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchCitizenOverview(controller.signal)
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load your overview')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  return (
    <div className="flex flex-col gap-6">
      <CitizenBannerCarousel />

      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="type-heading-lg m-0">Your Citizen Portal</h2>
            <p className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
              Submit new complaints in Marathi, Hindi, or English and track progress on your
              submitted cases.
            </p>
          </div>
          <Button variant="primary" onClick={() => navigate('/citizen/submit')}>
            <MessageSquarePlus size={16} strokeWidth={1.75} aria-hidden="true" />
            Submit Grievance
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Submitted"
          value={data ? <NumberTicker value={data.total_submitted} /> : '—'}
          caption={loading ? 'Loading…' : 'Linked to your account'}
          icon={FileText}
        />
        <KpiCard
          label="Pending"
          value={data ? <NumberTicker value={data.pending_count} /> : '—'}
          caption="Submitted or triaged"
          icon={Inbox}
        />
        <KpiCard
          label="In Progress"
          value={data ? <NumberTicker value={data.in_progress_count} /> : '—'}
          caption="Under department review"
          icon={Clock}
        />
        <KpiCard
          label="Resolved"
          value={data ? <NumberTicker value={data.resolved_count} /> : '—'}
          caption="Completed or closed"
          icon={CheckCircle2}
        />
      </div>

      <Card surface="canvas">
        <div className="flex items-center justify-between mb-4">
          <h3 className="type-heading-sm">Recently Updated Complaints</h3>
          <Button variant="secondary" onClick={() => navigate('/citizen/my-grievances')}>
            View All
          </Button>
        </div>

        {loading ? (
          <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>
            Loading your grievances…
          </p>
        ) : data && data.recent_grievances.length === 0 ? (
          <div className="py-8 text-center">
            <Bell size={22} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-muted)' }} />
            <p className="type-body-sm m-0 mt-2" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
              No grievances submitted yet
            </p>
            <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
              Submit your first complaint to track its progress here.
            </p>
          </div>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {data?.recent_grievances.map((item) => (
              <li
                key={item.grievance_id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  border: '1px solid var(--color-hairline)',
                  borderRadius: 'var(--radius-xs)',
                }}
              >
                <div>
                  <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                    {item.grievance_id}
                  </p>
                  <p className="type-body-sm m-0 mt-0.5" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                    {item.title}
                  </p>
                  <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                    {item.assigned_department || 'Pending department'} · Updated{' '}
                    {new Date(item.updated_at).toLocaleDateString()}
                  </p>
                </div>
                <span
                  className="type-body-xs px-3 py-1"
                  style={{
                    borderRadius: 'var(--radius-full)',
                    backgroundColor: 'var(--color-canvas)',
                    border: '1px solid var(--color-hairline)',
                    color: 'var(--color-ink)',
                    fontWeight: 600,
                  }}
                >
                  {item.status.replace('_', ' ')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
