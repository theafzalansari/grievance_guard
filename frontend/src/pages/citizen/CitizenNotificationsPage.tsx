import { Bell } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card } from '../../components'
import {
  fetchCitizenNotifications,
  type CitizenNotificationItem,
} from '../../services/roleWorkspaceService'

export function CitizenNotificationsPage() {
  const [items, setItems] = useState<CitizenNotificationItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchCitizenNotifications(controller.signal)
      .then((res) => {
        setItems(res.items)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load notifications')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  return (
    <Card surface="canvas">
      <div className="flex items-center gap-2 mb-4">
        <Bell size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
        <h2 className="type-heading-sm m-0">Grievance Updates &amp; Notifications</h2>
      </div>

      {loading ? (
        <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>Loading updates…</p>
      ) : error ? (
        <p className="type-body-sm m-0" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>{error}</p>
      ) : items.length === 0 ? (
        <p className="type-body-sm m-0" style={{ color: 'var(--color-muted)' }}>No notifications yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {items.map((n) => (
            <li
              key={n.grievance_id}
              className="p-3.5"
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-xs)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                  {n.grievance_id} · {n.status.replace('_', ' ')}
                </span>
                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  {new Date(n.updated_at).toLocaleString()}
                </span>
              </div>
              <p className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {n.title}
              </p>
              {n.resolution_note && (
                <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-body)' }}>
                  Resolution: {n.resolution_note}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
