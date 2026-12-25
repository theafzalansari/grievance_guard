import { Bell, CheckCircle2, Clock, FileText, Inbox, MessageSquarePlus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, CitizenBannerCarousel, KpiCard, NumberTicker } from '../../components'
import { useLanguage } from '../../contexts/LanguageContext'
import { fetchCitizenOverview, type CitizenOverviewResponse } from '../../services/roleWorkspaceService'

export function CitizenOverviewPage() {
  const navigate = useNavigate()
  const { t } = useLanguage()
  const [data, setData] = useState<CitizenOverviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback((signal?: AbortSignal) => {
    setLoading(true)
    fetchCitizenOverview(signal)
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (signal?.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load your overview')
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false)
      })
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  return (
    <div className="flex flex-col gap-6">
      <CitizenBannerCarousel />

      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="type-heading-lg m-0">{t('citizenPortal.title')}</h2>
            <p className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
              {t('citizenPortal.subtitle')}
            </p>
          </div>
          <Button variant="primary" onClick={() => navigate('/citizen/submit')}>
            <MessageSquarePlus size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('citizenPortal.submitGrievance')}
          </Button>
        </div>
      </Card>

      {error && (
        <Card surface="canvas">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="type-body-sm m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
              {error}
            </p>
            <Button variant="secondary" onClick={() => load()}>
              {t('common.retry')}
            </Button>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label={t('citizenPortal.totalSubmitted')}
          value={loading ? <span className="inline-block h-7 w-12 animate-pulse rounded bg-[var(--color-hairline)]" /> : data ? <NumberTicker value={data.total_submitted} /> : '—'}
          caption={loading ? t('common.loading') : 'Linked to your account'}
          icon={FileText}
        />
        <KpiCard
          label={t('citizenPortal.pending')}
          value={loading ? <span className="inline-block h-7 w-12 animate-pulse rounded bg-[var(--color-hairline)]" /> : data ? <NumberTicker value={data.pending_count} /> : '—'}
          caption="Submitted or triaged"
          icon={Inbox}
        />
        <KpiCard
          label={t('citizenPortal.inProgress')}
          value={loading ? <span className="inline-block h-7 w-12 animate-pulse rounded bg-[var(--color-hairline)]" /> : data ? <NumberTicker value={data.in_progress_count} /> : '—'}
          caption="Under department review"
          icon={Clock}
        />
        <KpiCard
          label={t('citizenPortal.resolved')}
          value={loading ? <span className="inline-block h-7 w-12 animate-pulse rounded bg-[var(--color-hairline)]" /> : data ? <NumberTicker value={data.resolved_count} /> : '—'}
          caption="Completed or closed"
          icon={CheckCircle2}
        />
      </div>

      <Card surface="canvas">
        <div className="flex items-center justify-between mb-4">
          <h3 className="type-heading-sm">{t('citizenPortal.recentTitle')}</h3>
          <Button variant="secondary" onClick={() => navigate('/citizen/my-grievances')}>
            {t('citizenPortal.viewAll')}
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
