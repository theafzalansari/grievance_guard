import { PortalHeader } from '../../components/PortalHeader'
import { ArrowUpRight, CheckCircle2, ChevronRight, Clock, FileText, Inbox, Mic, Phone, Plus, Search } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, Card, KpiCard, NumberTicker, StatusBadge } from '../../components'
import { useLanguage } from '../../contexts/LanguageContext'
import { fetchCitizenOverview, type CitizenOverviewResponse } from '../../services/roleWorkspaceService'

export function CitizenOverviewPage() {
  const navigate = useNavigate()
  const { t, language } = useLanguage()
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

  const recent = [...(data?.recent_grievances ?? [])].sort(
    (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at),
  )
  const latest = recent[0]
  const review = recent.find(item => item.status === 'pending_citizen_confirmation')
  const track = (id: string) => `/citizen/track?id=${encodeURIComponent(id)}`
  const metric = (value?: number) => loading ? '…' : value == null ? '—' : <NumberTicker value={value} />
  const submit = (
    <Button variant="primary" onClick={() => navigate('/citizen/submit')}>
      <Plus size={16} aria-hidden="true" />
      {t('citizenPortal.submitGrievance')}
    </Button>
  )

  return (
    <div className="flex flex-col gap-6">
      <PortalHeader eyebrow={t('citizenPortal.eyebrow')} title={t('citizenPortal.title')} subtitle={t('citizenPortal.subtitle')}>
        {submit}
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
        <KpiCard label={t('citizenPortal.open')} value={metric(data ? data.total_submitted - data.resolved_count : undefined)} icon={FileText} />
        <KpiCard label={t('citizenPortal.inProgress')} value={metric(data?.in_progress_count)} tone="amber" icon={Clock} />
        <KpiCard label={t('citizenPortal.resolved')} value={metric(data?.resolved_count)} tone="green" icon={CheckCircle2} />
        <KpiCard label={t('citizenPortal.pending')} value={metric(data?.pending_count)} tone="amber" icon={Inbox} />
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-8" style={{ padding: 0 }}>
          <div className="flex items-center justify-between gap-2 px-5 py-4">
            <h3 className="type-heading-sm m-0">{t('citizenPortal.list')}</h3>
            <Link className="inline-flex items-center gap-1 text-sm" to="/citizen/my-grievances">
              {t('citizenPortal.viewAll')} <ArrowUpRight size={14} />
            </Link>
          </div>
          {loading ? <p className="gg-state" data-state="loading" role="status">{t('common.loading')}</p> : data && !latest ? (
            <div className="flex flex-col items-center gap-3 border-t border-[var(--color-hairline)] py-10">
              <Inbox size={24} aria-hidden="true" />
              <p className="type-body-sm m-0">{t('citizenPortal.empty')}</p>
              <Link className="text-sm font-semibold" to="/citizen/submit">{t('citizenPortal.submitGrievance')} ↗</Link>
            </div>
          ) : (
            <ul className="m-0 list-none p-0">
              {recent.map((item, index) => (
                <li key={item.grievance_id} className="border-t border-[var(--color-hairline)]">
                  <Link to={track(item.grievance_id)} className="flex items-center gap-2 px-4 py-4 no-underline hover:bg-[var(--color-canvas)] hover:no-underline sm:gap-4 sm:px-5">
                    <span className="font-mono text-xs text-[var(--color-muted)]">{String(index + 1).padStart(2, '0')}</span>
                    <div className="min-w-0 flex-1">
                      <p className="m-0 truncate text-sm font-semibold text-[var(--color-ink)]" title={item.title}>{item.title}</p>
                      <p className="type-body-xs m-0 mt-1 truncate text-[var(--color-muted)]">
                        {item.grievance_id} · {item.assigned_department || item.category} · {new Date(item.updated_at).toLocaleDateString(language)}
                      </p>
                    </div>
                    <StatusBadge status={item.status} label={t(`status.${item.status}`)} showIcon={false} className="max-w-[40%] whitespace-normal! text-center" />
                    <ChevronRight size={15} className="shrink-0 text-[var(--color-muted)]" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <aside className="grid min-w-0 gap-4 lg:col-span-4">
          <Card className="flex flex-col gap-3 text-sm">
            <h3 className="type-heading-sm m-0">{t('citizenPortal.next')}</h3>
            {review ? (
              <Link to={track(review.grievance_id)}>{t('citizenPortal.review')} · {review.grievance_id} ↗</Link>
            ) : (
              <>
                <Link className="flex items-center gap-2" to="/citizen/track"><Search size={15} />{t('sidebar.trackGrievance')}</Link>
                <Link className="flex items-center gap-2" to="/citizen/voice-companion"><Mic size={15} />{t('sidebar.voiceCompanion')}</Link>
                <a className="flex items-center gap-2 no-underline hover:underline" href="tel:02048565479"><Phone size={15} />{t('footer.ivrLabel')}: 02048565479</a>
              </>
            )}
          </Card>
          <Card className="flex flex-col gap-3">
            <h3 className="type-heading-sm m-0">{t('citizenPortal.latest')}</h3>
            {latest ? (
              <Link className="flex flex-col items-start gap-2 text-sm" to={track(latest.grievance_id)}>
                <StatusBadge status={latest.status} label={t(`status.${latest.status}`)} />
                <span>{latest.title} ↗</span>
                <span className="type-body-xs text-[var(--color-muted)]">{latest.assigned_department || latest.category} · {new Date(latest.updated_at).toLocaleString(language)}</span>
              </Link>
            ) : <span className="type-body-xs">{loading ? t('common.loading') : data ? t('citizenPortal.empty') : '—'}</span>}
          </Card>
        </aside>
      </div>
    </div>
  )
}
