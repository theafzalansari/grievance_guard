import { Bell, Check, CheckCheck } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useOptionalAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { formatLocaleDateTime } from '../i18n/formatters'
import {
  fetchNotifications,
  fetchUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from '../services/notificationService'

export function NotificationBell() {
  const auth = useOptionalAuth()
  const { language, t } = useLanguage()
  const navigate = useNavigate()

  const [open, setOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [items, setItems] = useState<NotificationItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)

  const loadUnreadCount = useCallback(async (signal?: AbortSignal) => {
    if (!auth?.user) return
    try {
      const res = await fetchUnreadNotificationCount(signal)
      setUnreadCount(res.unread_count)
    } catch {
      // Keep UI quiet on background badge poll
    }
  }, [auth?.user])

  const loadPanelItems = useCallback(async () => {
    if (!auth?.user) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetchNotifications({ page: 1, pageSize: 15 })
      setItems(res.items)
      setUnreadCount(res.unread_count)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('notifications.error'))
    } finally {
      setLoading(false)
    }
  }, [auth?.user, t])

  useEffect(() => {
    if (!auth?.user) return
    const controller = new AbortController()
    void loadUnreadCount(controller.signal)
    return () => controller.abort()
  }, [auth?.user, loadUnreadCount])

  useEffect(() => {
    if (!open) return
    void loadPanelItems()
  }, [open, loadPanelItems])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false)
    }
    const onClickOutside = (ev: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(ev.target as Node)) {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onClickOutside)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onClickOutside)
    }
  }, [open])

  const handleMarkRead = async (item: NotificationItem) => {
    if (!item.is_read) {
      try {
        await markNotificationRead(item.notification_id)
        setItems((prev) =>
          prev.map((n) => (n.notification_id === item.notification_id ? { ...n, is_read: true } : n)),
        )
        setUnreadCount((c) => Math.max(0, c - 1))
      } catch {
        // Ignore transient failure
      }
    }
  }

  const handleOpenItem = async (item: NotificationItem) => {
    await handleMarkRead(item)
    setOpen(false)
    navigate(item.action_url)
  }

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead()
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })))
      setUnreadCount(0)
    } catch {
      // Ignore transient failure
    }
  }

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={unreadCount > 0
          ? `${t('notifications.bellLabel')} (${unreadCount} ${t('notifications.unread').toLowerCase()})`
          : t('notifications.bellLabel')}
        aria-expanded={open}
        className="relative inline-flex items-center justify-center cursor-pointer"
        style={{
          minWidth: 'var(--target-min-height)',
          minHeight: 'var(--target-min-height)',
          borderRadius: 'var(--radius-full)',
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-hairline)',
          color: 'var(--color-ink)',
        }}
      >
        <Bell size={18} strokeWidth={1.75} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            data-testid="notification-unread-badge"
            className="absolute -top-1 -right-1 inline-flex items-center justify-center px-1.5 text-[11px] font-semibold"
            style={{
              minWidth: '18px',
              height: '18px',
              borderRadius: 'var(--radius-full)',
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-on-primary)',
            }}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label={t('notifications.title')}
          className="gg-notifications absolute right-0 mt-2 w-80 sm:w-96 overflow-hidden"
          style={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
            borderRadius: 'var(--radius-sm)',
            boxShadow: 'var(--shadow-md)',
            zIndex: 40,
          }}
        >
          <div
            className="flex items-center justify-between gap-2 px-4 py-3"
            style={{ borderBottom: '1px solid var(--color-hairline)' }}
          >
            <span className="type-body-sm" style={{ fontWeight: 600, color: 'var(--color-ink)' }}>
              {t('notifications.title')}
            </span>
            {items.some((n) => !n.is_read) && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1 type-body-xs cursor-pointer bg-transparent border-0"
                style={{ color: 'var(--color-primary)', fontWeight: 600 }}
              >
                <CheckCheck size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>{t('notifications.markAllRead')}</span>
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto p-3">
            {loading ? (
              <p className="type-body-xs m-0 py-6 text-center" style={{ color: 'var(--color-muted)' }}>
                {t('notifications.loading')}
              </p>
            ) : error ? (
              <p className="type-body-xs m-0 py-4 text-center" style={{ color: 'var(--color-primary)' }}>
                {error}
              </p>
            ) : items.length === 0 ? (
              <p className="type-body-xs m-0 py-6 text-center" style={{ color: 'var(--color-muted)' }}>
                {t('notifications.empty')}
              </p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {items.map((item) => (
                  <li
                    key={item.notification_id}
                    className="p-3 transition-colors"
                    style={{
                      borderRadius: 'var(--radius-xs)',
                      border: '1px solid var(--color-hairline)',
                      backgroundColor: item.is_read ? 'var(--color-canvas)' : 'var(--color-surface)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void handleOpenItem(item)}
                        className="text-left bg-transparent border-0 p-0 cursor-pointer flex-1"
                      >
                        <div className="flex items-center gap-1.5 mb-0.5">
                          {!item.is_read && (
                            <span
                              aria-label={t('notifications.unread')}
                              className="inline-block rounded-full"
                              style={{
                                width: '7px',
                                height: '7px',
                                backgroundColor: 'var(--color-primary)',
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <span className="type-body-xs" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                            {item.event_type} · {item.grievance_id}
                          </span>
                        </div>
                        <p className="type-body-xs m-0" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                          {item.title}
                        </p>
                        <p className="type-body-xs m-0 mt-0.5" style={{ color: 'var(--color-muted)' }}>
                          {item.message}
                        </p>
                        <p className="type-body-xs m-0 mt-1" style={{ color: 'var(--color-faint)' }}>
                          {formatLocaleDateTime(item.created_at, language)}
                        </p>
                      </button>

                      {!item.is_read && (
                        <button
                          type="button"
                          onClick={() => void handleMarkRead(item)}
                          aria-label={t('notifications.markRead')}
                          className="inline-flex items-center justify-center p-1 cursor-pointer bg-transparent border-0 shrink-0"
                          style={{ color: 'var(--color-muted)' }}
                        >
                          <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
