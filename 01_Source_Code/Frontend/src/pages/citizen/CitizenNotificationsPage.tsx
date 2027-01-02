import { Bell, Check, CheckCheck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card } from '../../components'
import { useLanguage } from '../../contexts/LanguageContext'
import { formatLocaleDateTime } from '../../i18n/formatters'
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from '../../services/notificationService'

export function CitizenNotificationsPage() {
  const { language, t } = useLanguage()
  const navigate = useNavigate()
  const [items, setItems] = useState<NotificationItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetchNotifications({ page: 1, pageSize: 30 }, signal)
      setItems(res.items)
    } catch (err: unknown) {
      if (signal?.aborted) return
      setError(err instanceof Error ? err.message : t('notifications.error'))
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [t])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  const handleMarkRead = async (item: NotificationItem) => {
    if (!item.is_read) {
      try { await markNotificationRead(item.notification_id) }
      catch { setError(t('notifications.error')); return }
      setItems((prev) =>
        prev.map((n) => (n.notification_id === item.notification_id ? { ...n, is_read: true } : n)),
      )
    }
  }

  const handleMarkAllRead = async () => {
    try { await markAllNotificationsRead() }
    catch { setError(t('notifications.error')); return }
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })))
  }

  return (
    <Card surface="canvas">
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-2">
          <Bell size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
          <h2 className="type-heading-sm m-0">{t('notifications.title')}</h2>
        </div>

        {items.some((n) => !n.is_read) && (
          <button
            type="button"
            onClick={() => void handleMarkAllRead()}
            className="inline-flex items-center gap-1.5 type-body-xs cursor-pointer bg-transparent border-0"
            style={{ color: 'var(--color-primary)', fontWeight: 600 }}
          >
            <CheckCheck size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{t('notifications.markAllRead')}</span>
          </button>
        )}
      </div>

      {loading ? (
        <p className="gg-state" data-state="loading" role="status">{t('notifications.loading')}</p>
      ) : error ? (
        <p className="gg-state" data-state="error" role="alert">{error} <button className="underline" type="button" onClick={() => void load()}>Retry</button></p>
      ) : items.length === 0 ? (
        <p className="gg-state" data-state="empty">{t('notifications.empty')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {items.map((n) => (
            <li
              key={n.notification_id}
              className="p-3.5"
              style={{
                backgroundColor: n.is_read ? 'var(--color-canvas)' : 'var(--color-surface)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-xs)',
              }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                  {n.event_type} · {n.grievance_id}
                </span>
                <div className="flex items-center gap-3">
                  <span className="type-body-xs" style={{ color: 'var(--color-muted)' }}>
                    {formatLocaleDateTime(n.created_at, language)}
                  </span>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(n)}
                      aria-label={t('notifications.markRead')}
                      className="inline-flex items-center gap-1 type-body-xs cursor-pointer bg-transparent border-0"
                      style={{ color: 'var(--color-primary)', fontWeight: 600 }}
                    >
                      <Check size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span>{t('notifications.markRead')}</span>
                    </button>
                  )}
                </div>
              </div>
              <p className="type-body-sm m-0 mt-1" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {n.title}
              </p>
              <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-body)' }}>
                {n.message}
              </p>
              <button
                type="button"
                onClick={() => {
                  void handleMarkRead(n)
                  navigate(n.action_url)
                }}
                className="mt-2 type-body-xs cursor-pointer bg-transparent border-0 p-0"
                style={{ color: 'var(--color-primary)', fontWeight: 600 }}
              >
                {t('notifications.viewGrievance')} →
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
