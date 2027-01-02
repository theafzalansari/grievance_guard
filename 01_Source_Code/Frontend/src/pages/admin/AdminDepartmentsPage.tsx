import { RecordIdentity } from '../../components/RecordIdentity'
import { Building2, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card } from '../../components'
import { useLanguage } from '../../contexts/LanguageContext'
import {
  fetchAdminDepartments,
  type DepartmentPerformanceItem,
} from '../../services/adminOpsService'

export function AdminDepartmentsPage() {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [items, setItems] = useState<DepartmentPerformanceItem[]>([])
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
    fetchAdminDepartments(controller.signal)
      .then((res) => {
        setItems(res.items)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load departments')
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
          <Building2 size={18} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
          <h2 className="type-heading-md m-0">{t('adminOps.departmentPerformance')}</h2>
        </div>
        <Button variant="secondary" onClick={refresh}>
          <RefreshCw size={15} aria-hidden="true" />
          {t('common.refresh')}
        </Button>
      </div>

      {error && <Card surface="canvas"><p className="gg-state" data-state="error" role="alert">{error} <button type="button" className="ml-2 underline" onClick={refresh}>Retry</button></p></Card>}

      <Card surface="canvas" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <p className="gg-state" data-state="loading" role="status">Loading departments…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr style={{ backgroundColor: 'var(--color-surface)', borderBottom: '1px solid var(--color-hairline)' }}>
                  <th className="type-body-xs px-6 py-3">Department</th>
                  <th className="type-body-xs px-4 py-3">Staff</th>
                  <th className="type-body-xs px-4 py-3">Workload</th>
                  <th className="type-body-xs px-4 py-3">Pending</th>
                  <th className="type-body-xs px-4 py-3">Resolved</th>
                  <th className="type-body-xs px-4 py-3">Overdue</th>
                  <th className="type-body-xs px-4 py-3">Escalated</th>
                  <th className="type-body-xs px-6 py-3 text-right">Rate / Avg</th>
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <tr
                    key={d.department_id}
                    onClick={() => navigate(`/app/admin/departments/${encodeURIComponent(d.department_id)}`)}
                    className="cursor-pointer"
                    style={{ borderBottom: '1px solid var(--color-hairline)' }}
                  >
                    <td className="px-6 py-3 type-body-sm font-semibold" style={{ color: 'var(--color-primary)' }}><RecordIdentity kind="person" title={d.department_name} /></td>
                    <td className="px-4 py-3 type-body-xs">{d.staff_count}</td>
                    <td className="px-4 py-3 type-body-xs">{d.total_assigned}</td>
                    <td className="px-4 py-3 type-body-xs">{d.pending}</td>
                    <td className="px-4 py-3 type-body-xs">{d.resolved}</td>
                    <td className="px-4 py-3 type-body-xs">{d.overdue}</td>
                    <td className="px-4 py-3 type-body-xs">{d.escalated}</td>
                    <td className="px-6 py-3 text-right type-body-xs">
                      {d.resolution_rate}% · {d.avg_resolution_hours != null ? `${d.avg_resolution_hours}h` : '—'}
                    </td>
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
