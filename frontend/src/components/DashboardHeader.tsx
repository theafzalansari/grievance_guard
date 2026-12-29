import { Menu, User } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useLanguage } from '../contexts/LanguageContext'
import type { TranslationKey } from '../i18n/translations'
import { findNavItemByPath } from '../routes/navigation'
import { LanguageSwitcher } from './LanguageSwitcher'
import { NotificationBell } from './NotificationBell'
import { ThemeToggle } from './ThemeToggle'

const HEADER_TITLE_KEY_BY_PATH: Record<string, TranslationKey> = {
  '/app/overview': 'sidebar.overview',
  '/app/grievances': 'sidebar.grievances',
  '/app/intake': 'sidebar.citizenIntake',
  '/app/departments': 'sidebar.departments',
  '/app/clusters': 'sidebar.incidentClusters',
  '/app/sla': 'sidebar.slaMonitoring',
  '/app/ai-operations': 'sidebar.aiOperations',
  '/app/audit-logs': 'sidebar.auditLogs',
  '/app/gis': 'gis.navLabel',
  '/app/settings': 'sidebar.settings',
  '/app/admin/overview': 'adminNav.overview',
  '/app/admin/grievances': 'adminNav.grievances',
  '/app/admin/departments': 'adminNav.departments',
  '/app/admin/officers': 'adminNav.officers',
  '/app/admin/activity': 'adminNav.activity',
  '/app/admin/incident-map': 'adminNav.incidentMap',
  '/app/admin/users': 'adminNav.accounts',
}

interface DashboardHeaderProps {
  onOpenMobileMenu: () => void
}

export function DashboardHeader({ onOpenMobileMenu }: DashboardHeaderProps) {
  const location = useLocation()
  const { t } = useLanguage()
  const currentNav = findNavItemByPath(location.pathname)

  return (
    <header
      className="gg-workspace-header sticky top-0 z-35"
      style={{
        backgroundColor: 'var(--color-canvas)',
        borderBottom: '1px solid var(--color-hairline)',
      }}
    >
      <div
        className="gg-toolbar mx-auto flex items-center justify-between gap-4"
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
            <h1 className="type-heading-md">
              {HEADER_TITLE_KEY_BY_PATH[location.pathname]
                ? t(HEADER_TITLE_KEY_BY_PATH[location.pathname])
                : currentNav.label}
            </h1>
            <p
              className="type-body-xs m-0 hidden sm:block"
              style={{ color: 'var(--color-muted)' }}
            >
              {currentNav.description}
            </p>
          </div>
        </div>

        {/* Right: Language, Theme, Notifications & Profile */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 relative">
          <LanguageSwitcher />
          <ThemeToggle />

          <NotificationBell />

          <Link
            to="/app/settings"
            aria-label="Workspace settings"
            className="inline-flex items-center justify-center rounded-lg hover:bg-[var(--color-surface)]"
            style={{
              minWidth: '36px',
              minHeight: '36px',
              backgroundColor: 'var(--color-canvas)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-ink)',
            }}
          >
            <User size={17} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  )
}
