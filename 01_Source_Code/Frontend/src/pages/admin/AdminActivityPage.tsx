import { ActivityList } from '../../components/ActivityList'
import { ThemedSelect } from '../../components/ThemedSelect'
import { RefreshCw, ScrollText } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button, Card } from '../../components'
import { useLanguage } from '../../contexts/LanguageContext'
import { fetchAdminActivity, type OperationalActivityItem } from '../../services/adminOpsService'

export function AdminActivityPage() {
  const { t } = useLanguage()
  const [actorType, setActorType] = useState('')
  const [grievanceId, setGrievanceId] = useState('')
  const [includeAi, setIncludeAi] = useState(false)
  const [items, setItems] = useState<OperationalActivityItem[]>([])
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
    fetchAdminActivity(
      {
        actor_type: actorType || undefined,
        grievance_id: grievanceId.trim() || undefined,
        include_ai_system: includeAi,
        page: 1,
        page_size: 40,
      },
      controller.signal,
    )
      .then((res) => {
        setItems(res.items)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load operational activity')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [actorType, grievanceId, includeAi, tick])

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <ScrollText size={18} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
            <h2 className="type-heading-sm m-0">{t('adminOps.activityTitle')}</h2>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <input
              type="text"
              placeholder="Grievance ID…"
              value={grievanceId}
              onChange={(e) => setGrievanceId(e.target.value)}
              className="w-44 shrink-0 px-3 type-body-sm"
              style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
            />
            <div className="w-auto min-w-[210px] max-w-[260px] shrink-0">
              <ThemedSelect
                aria-label="Filter Actor Type"
                value={actorType}
                onChange={(e) => setActorType(e.target.value)}
                className="px-3 type-body-sm"
                style={{ minHeight: 'var(--target-min-height)', borderRadius: 'var(--radius-xs)', border: '1px solid var(--color-hairline)' }}
              >
                <option value="">Human Operations (Default)</option>
                <option value="officer">Officer / Admin</option>
                <option value="citizen">Citizen</option>
                <option value="AI_SYSTEM">AI_SYSTEM</option>
              </ThemedSelect>
            </div>
            <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap type-body-xs cursor-pointer">
              <input type="checkbox" checked={includeAi} onChange={(e) => setIncludeAi(e.target.checked)} />
              Include AI_SYSTEM events
            </label>
            <Button variant="secondary" onClick={refresh} className="shrink-0 whitespace-nowrap">
              <RefreshCw size={15} aria-hidden="true" />
              {t('common.refresh')}
            </Button>
          </div>
        </div>
      </Card>

      {error && <Card surface="canvas"><p className="gg-state" data-state="error" role="alert">{error} <button type="button" className="ml-2 underline" onClick={refresh}>Retry</button></p></Card>}

      <Card surface="canvas">
        {loading ? (
          <p className="gg-state" data-state="loading" role="status">Loading audit timeline…</p>
        ) : items.length === 0 ? (
          <p className="gg-state" data-state="empty">No operational events match the selected filters.</p>
        ) : (
          <ActivityList items={items} />
        )}
      </Card>
    </div>
  )
}
