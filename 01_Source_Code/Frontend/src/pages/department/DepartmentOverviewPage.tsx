import { PortalHeader } from '../../components/PortalHeader'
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
      <PortalHeader
        eyebrow={data ? `${data.department_id} · ${data.department_name ?? ''}` : t('sidebar.roleDepartment')}
        title={t('deptPortal.title')}
        subtitle={t('deptPortal.subtitle')}
      >
        <Button variant="primary" onClick={() => navigate('/department/grievances')}>
          {t('deptPortal.manageQueue')}
        </Button>
      </PortalHeader>

      {error && (
        <Card surface="canvas">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="gg-state" data-state="error" role="alert">{error}</p>
            <Button variant="secondary" onClick={() => load()}>
              {t('common.retry')}
            </Button>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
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
          tone="amber"
          label={t('deptPortal.pendingInProgress')}
          value={loading ? <span className="inline-block h-7 w-12 animate-pulse rounded bg-[var(--color-hairline)]" /> : data ? <NumberTicker value={data.in_progress} /> : '—'}
          caption={`${data?.pending_review ?? 0} in review`}
          icon={Clock}
        />
        <KpiCard
          tone="green"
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
