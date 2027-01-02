import { Activity } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card } from '../../components'
import type { AuditEvent } from '../../services/auditService'
import { fetchDepartmentActivity } from '../../services/roleWorkspaceService'

export function DepartmentActivityPage() {
  const [items, setItems] = useState<AuditEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetchDepartmentActivity(controller.signal)
      .then((res) => {
        setItems(res.items)
        setError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unable to load department activity')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [attempt])

  return (
    <Card surface="canvas">
      <div className="flex items-center gap-2 mb-4">
        <Activity size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
        <h2 className="type-heading-sm m-0">Department Activity Log</h2>
      </div>

      {loading ? (
        <p className="gg-state" data-state="loading" role="status">Loading department activity…</p>
      ) : error ? (
        <p className="gg-state" data-state="error" role="alert">{error} <button type="button" className="ml-2 underline" onClick={() => { setLoading(true); setError(null); setAttempt(n => n + 1) }}>Retry</button></p>
      ) : items.length === 0 ? (
        <p className="gg-state" data-state="empty">No department activity recorded yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {items.map((ev) => (
            <li
              key={ev.event_id}
              className="p-3.5"
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-xs)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="type-body-xs" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {ev.event_type}
                </span>
                <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                  {new Date(ev.timestamp).toLocaleString()}
                </span>
              </div>
              <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-muted)' }}>
                {ev.entity_type} · {ev.entity_id} · {ev.actor_type}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
