import { AlertTriangle, CheckCircle2, Clock, FileText, Inbox } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, KpiCard, NumberTicker } from '../../components'
import { useLanguage } from '../../contexts/LanguageContext'
import {
  fetchDepartmentOverview,
  type DepartmentOverviewResponse,
} from '../../services/roleWorkspaceService'

export function DepartmentOverviewPage() {
  const navigate = useNavigate()
  const { t } = useLanguage()
  const [data, setData] = useState<DepartmentOverviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback((signal?: AbortSignal) => {
    setLoading(true)
    fetchDepartmentOverview(signal)
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err: unknown) => {
        if (signal?.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load department overview')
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
      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="type-body-xs m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
              {data ? `${data.department_id} · ${data.department_name ?? ''}` : 'Department Queue'}
            </p>
            <h2 className="type-heading-lg m-0 mt-1">{t('deptPortal.title')}</h2>
            <p className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
              {t('deptPortal.subtitle')}
            </p>
          </div>
          <Button variant="primary" onClick={() => navigate('/department/grievances')}>
            {t('deptPortal.manageQueue')}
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
          label={t('deptPortal.totalAssigned')}
          value={loading ? <span className="inline-block h-7 w-12 animate-pulse rounded bg-[var(--color-hairline)]" /> : data ? <NumberTicker value={data.total_assigned} /> : '—'}
          caption={loading ? t('common.loading') : 'Scoped to department'}
          icon={FileText}
        />
        <KpiCard
          label={t('deptPortal.newlyAssigned')}
          value={loading ? <span className="inline-block h-7 w-12 animate-pulse rounded bg-[var(--color-hairline)]" /> : data ? <NumberTicker value={data.newly_assigned} /> : '—'}
          caption="Submitted or triaged"
          icon={Inbox}
        />
        <KpiCard
          label={t('deptPortal.pendingInProgress')}
          value={loading ? <span className="inline-block h-7 w-12 animate-pulse rounded bg-[var(--color-hairline)]" /> : data ? <NumberTicker value={data.in_progress} /> : '—'}
          caption={`${data?.pending_review ?? 0} in review`}
          icon={Clock}
        />
        <KpiCard
          label={t('deptPortal.resolved')}
          value={loading ? <span className="inline-block h-7 w-12 animate-pulse rounded bg-[var(--color-hairline)]" /> : data ? <NumberTicker value={data.resolved} /> : '—'}
          caption="Completed by department"
          icon={CheckCircle2}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <KpiCard
          label="SLA At Risk"
          value={data ? <NumberTicker value={data.sla_at_risk} /> : '—'}
          caption="Approaching SLA deadline"
          icon={AlertTriangle}
        />
        <KpiCard
          label="Overdue (Breached)"
          value={data ? <NumberTicker value={data.overdue} /> : '—'}
          caption="Exceeded category SLA target"
          icon={AlertTriangle}
        />
      </div>
    </div>
  )
}
