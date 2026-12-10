import { Activity, Bell, Menu } from 'lucide-react'
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { findNavItemByPath } from '../routes/navigation'
import type { HealthCheckState } from '../hooks/useHealthCheck'

interface DashboardHeaderProps {
  onOpenMobileMenu: () => void
  health: HealthCheckState & { refresh: () => void }
}

export function DashboardHeader({ onOpenMobileMenu, health }: DashboardHeaderProps) {
  const location = useLocation()
  const currentNav = findNavItemByPath(location.pathname)
  const [notificationsOpen, setNotificationsOpen] = useState(false)

  const apiLabel =
    health.state === 'ready'
      ? `API · ${health.data.status.toUpperCase()}`
      : health.state === 'loading'
        ? 'API · Checking'
        : 'API · Offline'

  return (
    <header
      className="sticky top-0 z-10"
      style={{
        backgroundColor: 'var(--color-canvas)',
        borderBottom: '1px solid var(--color-hairline)',
      }}
    >
      <div
        className="mx-auto flex items-center justify-between gap-4"
        style={{
          maxWidth: 'var(--container-max-width)',
          minHeight: 'var(--header-height)',
          paddingLeft: 'var(--container-padding-x)',
          paddingRight: 'var(--container-padding-x)',
        }}
      >
        {/* Left: Mobile menu button + Route Title & Context */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="inline-flex lg:hidden items-center justify-center cursor-pointer shrink-0"
            style={{
              minWidth: 'var(--target-min-height)',
              minHeight: 'var(--target-min-height)',
              borderRadius: 'var(--radius-xs)',
              border: '1px solid var(--color-hairline)',
              backgroundColor: 'var(--color-canvas)',
              color: 'var(--color-ink)',
            }}
          >
            <Menu size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>

          <div className="min-w-0">
            <h1 className="type-heading-md truncate">{currentNav.label}</h1>
            <p
              className="type-body-xs m-0 truncate hidden sm:block"
              style={{ color: 'var(--color-muted)' }}
            >
              {currentNav.description}
            </p>
          </div>
        </div>

        {/* Right: Live API Health, Notifications & Profile */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0 relative">
          <button
            type="button"
            onClick={health.refresh}
            title="Refresh FastAPI health check"
            className="hidden sm:inline-flex items-center gap-2 px-3.5 cursor-pointer"
            style={{
              minHeight: '36px',
              borderRadius: 'var(--radius-full)',
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-body)',
              fontSize: 'var(--text-body-xs-size)',
              fontWeight: 600,
            }}
          >
            <Activity
              size={14}
              strokeWidth={1.75}
              aria-hidden="true"
              style={{
                color:
                  health.state === 'ready' ? 'var(--color-primary)' : 'var(--color-muted)',
              }}
            />
            <span>{apiLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => setNotificationsOpen((prev) => !prev)}
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
            className="inline-flex items-center justify-center cursor-pointer"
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
          </button>

          <div
            className="flex items-center gap-2.5 pl-1 pr-3"
            style={{
              minHeight: 'var(--target-min-height)',
              borderRadius: 'var(--radius-full)',
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-hairline)',
            }}
          >
            <span
              aria-hidden="true"
              className="flex items-center justify-center"
              style={{
                width: '32px',
                height: '32px',
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                color: 'var(--color-ink)',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              AD
            </span>
            <span
              className="type-body-xs hidden md:inline"
              style={{ color: 'var(--color-ink)', fontWeight: 600 }}
            >
              Officer
            </span>
          </div>

          {notificationsOpen && (
            <div
              role="region"
              aria-label="Recent notifications"
              className="absolute right-0 top-full mt-2 w-72 p-4 z-30"
              style={{
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <div className="flex items-center justify-between mb-2">
                <p
                  className="type-body-sm m-0"
                  style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                >
                  Notifications
                </p>
                <span
                  className="type-body-xs"
                  style={{ color: 'var(--color-muted)' }}
                >
                  DEMO
                </span>
              </div>
              <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                No live alerts connected in Phase 1. Officer escalation alerts will appear here
                once the workflow engine is enabled.
              </p>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
