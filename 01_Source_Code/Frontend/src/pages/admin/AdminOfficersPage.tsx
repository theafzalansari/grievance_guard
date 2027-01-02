import { StatusBadge } from '../../components/StatusBadge'
import { RecordIdentity } from '../../components/RecordIdentity'
import { RefreshCw, Users } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card } from '../../components'
import { useLanguage } from '../../contexts/LanguageContext'
import { fetchAdminOfficers, type OfficerPerformanceItem } from '../../services/adminOpsService'

export function AdminOfficersPage() {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [items, setItems] = useState<OfficerPerformanceItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const refresh = useCallback(() => {
    setLoading(true)
    setError(null)
    setTick((n) => n + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchAdminOfficers(controller.signal)
      .then((res) => {
        setItems(res.items)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load officers')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [tick])

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users size={18} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
          <h2 className="type-heading-md m-0">{t('adminOps.officerPerformance')}</h2>
        </div>
        <Button variant="secondary" onClick={refresh}>
          <RefreshCw size={15} aria-hidden="true" />
          {t('common.refresh')}
        </Button>
      </div>

      {error && <Card surface="canvas"><p className="gg-state" data-state="error" role="alert">{error} <button type="button" className="ml-2 underline" onClick={refresh}>Retry</button></p></Card>}

      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <p className="gg-state" data-state="loading" role="status">Loading officers…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr style={{ backgroundColor: 'var(--color-surface)', borderBottom: '1px solid var(--color-hairline)' }}>
                  <th className="type-body-xs px-6 py-3">Officer</th>
                  <th className="type-body-xs px-4 py-3">Department</th>
                  <th className="type-body-xs px-4 py-3">Assigned</th>
                  <th className="type-body-xs px-4 py-3">Pending</th>
                  <th className="type-body-xs px-4 py-3">Resolved</th>
                  <th className="type-body-xs px-4 py-3">Overdue</th>
                  <th className="type-body-xs px-6 py-3 text-right">Last Activity</th>
                  <th className="type-body-xs px-5 py-3 text-right">Role</th>
                </tr>
              </thead>
              <tbody>
                {items.map((o) => (
                  <tr
                    key={o.user_id}
                    onClick={() => navigate(`/app/admin/officers/${encodeURIComponent(o.user_id)}`)}
                    className="cursor-pointer"
                    style={{ borderBottom: '1px solid var(--color-hairline)' }}
                  >
                    <td className="px-6 py-3">
                      <RecordIdentity kind="person" title={o.full_name} meta={o.email} />
                    </td>
                    <td className="px-4 py-3 type-body-xs">{o.department_name || 'Global / Officer'}</td>
                    <td className="px-4 py-3 type-body-xs">{o.assigned_grievances}</td>
                    <td className="px-4 py-3 type-body-xs">{o.pending}</td>
                    <td className="px-4 py-3 type-body-xs">{o.resolved}</td>
                    <td className="px-4 py-3 type-body-xs">{o.overdue}</td>
                    <td className="px-6 py-3 text-right type-body-xs" style={{ color: 'var(--color-muted)' }}>
                      {o.last_activity_at ? new Date(o.last_activity_at).toLocaleDateString() : 'Unavailable'}
                    </td>
                    <td className="px-5 text-right"><StatusBadge status={o.role} showIcon={false} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
