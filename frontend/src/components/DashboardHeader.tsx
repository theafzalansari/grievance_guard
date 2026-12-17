import { Bell, ExternalLink, Menu, User } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { findNavItemByPath } from '../routes/navigation'
import { LanguageSwitcher } from './LanguageSwitcher'

interface DashboardHeaderProps {
  onOpenMobileMenu: () => void
}

export function DashboardHeader({ onOpenMobileMenu }: DashboardHeaderProps) {
  const location = useLocation()
  const currentNav = findNavItemByPath(location.pathname)
  const [notificationsOpen, setNotificationsOpen] = useState(false)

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

        {/* Right: Language, Public Site Link, Notifications & Profile */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0 relative">
          <LanguageSwitcher />
          <Link
            to="/"
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 no-underline hover:no-underline"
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
            <span>Public Site</span>
            <ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" />
          </Link>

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

          <Link
            to="/app/settings"
            aria-label="Workspace settings"
            className="inline-flex items-center justify-center"
            style={{
              minWidth: 'var(--target-min-height)',
              minHeight: 'var(--target-min-height)',
              borderRadius: 'var(--radius-full)',
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-ink)',
            }}
          >
            <User size={18} strokeWidth={1.75} aria-hidden="true" />
          </Link>

          {notificationsOpen && (
            <div
              role="region"
              aria-label="Notifications"
              className="absolute right-0 top-full mt-2 w-72 p-4 z-30"
              style={{
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <p
                className="type-body-sm m-0 mb-1"
                style={{ color: 'var(--color-ink)', fontWeight: 600 }}
              >
                Notifications
              </p>
              <p className="type-body-xs m-0" style={{ color: 'var(--color-muted)' }}>
                No notifications yet. Officer escalation alerts will appear here once active
                grievance workflows are connected.
              </p>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
