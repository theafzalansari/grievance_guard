import {
  Building2,
  FileText,
  LayoutDashboard,
  LogOut,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Shield,
  User,
  Users,
  X,
} from 'lucide-react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useOptionalAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import type { TranslationKey } from '../i18n/translations'
import { PRIMARY_NAV_ITEMS, SETTINGS_NAV_ITEM, type NavItem } from '../routes/navigation'
import { BrandLogo } from './BrandLogo'

const OFFICER_NAV_KEY_BY_PATH: Record<string, TranslationKey> = {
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
}

const ADMIN_ACCOUNTS_ITEM: NavItem = {
  path: '/app/admin/users',
  label: 'Account Management',
  description: 'Admin-only user and department account provisioning.',
  icon: Shield,
}

interface SidebarProps {
  collapsed: boolean
  mobileOpen: boolean
  onToggleCollapse: () => void
  onCloseMobile: () => void
}

function SidebarLink({
  item,
  collapsed,
  onNavigate,
}: {
  item: NavItem
  collapsed: boolean
  onNavigate: () => void
}) {
  const Icon = item.icon

  return (
    <NavLink
      to={item.path}
      end={item.path === '/app/overview'}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      className="flex items-center gap-3 no-underline hover:no-underline transition-opacity"
      style={({ isActive }) => ({
        minHeight: 'var(--target-min-height)',
        paddingLeft: collapsed ? '0px' : '12px',
        paddingRight: collapsed ? '0px' : '12px',
        justifyContent: collapsed ? 'center' : 'flex-start',
        borderRadius: 'var(--radius-xs)',
        backgroundColor: isActive ? 'var(--color-canvas)' : 'transparent',
        border: isActive ? '1px solid var(--color-hairline)' : '1px solid transparent',
        borderLeft: isActive && !collapsed ? '3px solid var(--color-link)' : undefined,
        color: isActive ? 'var(--color-ink)' : 'var(--color-body)',
        fontSize: 'var(--text-body-sm-size)',
        fontWeight: isActive ? 600 : 400,
        letterSpacing: 'var(--text-body-sm-ls)',
      })}
    >
      {({ isActive }) => (
        <>
          <Icon
            size={18}
            strokeWidth={1.75}
            aria-hidden="true"
            style={{
              color: isActive ? 'var(--color-link)' : 'var(--color-muted)',
              flexShrink: 0,
            }}
          />
          {!collapsed && <span className="min-w-0 py-2 leading-snug">{item.label}</span>}
        </>
      )}
    </NavLink>
  )
}

export function Sidebar({
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
}: SidebarProps) {
  const auth = useOptionalAuth()
  const { t } = useLanguage()
  const navigate = useNavigate()

  const adminNavItems: NavItem[] = [
    { path: '/app/admin/overview', label: t('adminNav.overview'), description: 'Operational control centre', icon: LayoutDashboard },
    { path: '/app/admin/grievances', label: t('adminNav.grievances'), description: 'Global grievance monitoring & assignment', icon: FileText },
    { path: '/app/admin/departments', label: t('adminNav.departments'), description: 'Department performance & workload', icon: Building2 },
    { path: '/app/admin/officers', label: t('adminNav.officers'), description: 'Officer performance & accountability', icon: Users },
    { path: '/app/admin/activity', label: t('adminNav.activity'), description: 'Operational audit timeline', icon: ScrollText },
    { path: '/app/admin/incident-map', label: t('adminNav.incidentMap'), description: 'GIS phase integration', icon: MapPin },
    { ...ADMIN_ACCOUNTS_ITEM, label: t('adminNav.accounts') },
  ]

  const handleLogout = async () => {
    if (!auth) return
    await auth.logout()
    navigate('/login', { replace: true })
  }

  const desktopWidth = collapsed
    ? 'var(--sidebar-collapsed-width)'
    : 'var(--sidebar-width)'

  const sidebarContent = (isMobile: boolean) => {
    const isCompact = !isMobile && collapsed

    return (
      <div
        className="flex h-full flex-col"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderRight: '1px solid var(--color-hairline)',
        }}
      >
        {/* Brand & Collapse Header */}
        {isCompact ? (
          <div
            className="flex w-full flex-col items-center justify-center gap-1"
            style={{
              minHeight: 'var(--header-height)',
              borderBottom: '1px solid var(--color-hairline)',
            }}
          >
            <NavLink
              to="/"
              onClick={onCloseMobile}
              aria-label="GrievanceGuard home"
              className="inline-flex items-center justify-center no-underline hover:no-underline"
              style={{ minHeight: '32px', color: 'var(--color-ink)' }}
            >
              <BrandLogo size={24} />
            </NavLink>
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              aria-expanded={false}
              title="Expand sidebar"
              className="inline-flex h-8 w-8 items-center justify-center cursor-pointer"
              style={{
                borderRadius: 'var(--radius-xs)',
                color: 'var(--color-muted)',
                backgroundColor: 'transparent',
                border: 'none',
              }}
            >
              <PanelLeftOpen size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div
            className="flex items-center justify-between px-4"
            style={{
              minHeight: 'var(--header-height)',
              borderBottom: '1px solid var(--color-hairline)',
            }}
          >
            <NavLink
              to="/"
              onClick={onCloseMobile}
              className="flex items-center gap-2.5 no-underline hover:no-underline"
              style={{
                minHeight: 'var(--target-min-height)',
                color: 'var(--color-ink)',
              }}
            >
              <BrandLogo size={28} />
              <span
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 'var(--text-heading-sm-size)',
                  fontWeight: 600,
                  letterSpacing: 'var(--text-heading-sm-ls)',
                }}
              >
                GrievanceGuard
              </span>
            </NavLink>

            {isMobile ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="inline-flex items-center justify-center cursor-pointer"
                style={{
                  minWidth: 'var(--target-min-height)',
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  color: 'var(--color-body)',
                  backgroundColor: 'transparent',
                  border: 'none',
                }}
              >
                <X size={20} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                aria-expanded={true}
                title="Collapse sidebar"
                className="inline-flex items-center justify-center cursor-pointer"
                style={{
                  minWidth: 'var(--target-min-height)',
                  minHeight: 'var(--target-min-height)',
                  borderRadius: 'var(--radius-xs)',
                  color: 'var(--color-muted)',
                  backgroundColor: 'transparent',
                  border: 'none',
                }}
              >
                <PanelLeftClose size={18} strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Primary Navigation */}
        <nav
          aria-label="Workspace navigation"
          className="flex-1 overflow-y-auto px-3 py-4"
        >
          {!isCompact && (
            <p
              className="type-body-xs m-0 px-3"
              style={{
                color: 'var(--color-faint)',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                marginBottom: 'var(--space-xxs)',
              }}
            >
              {t('sidebar.operations')}
            </p>
          )}
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {(auth?.user?.role === 'admin'
              ? adminNavItems
              : PRIMARY_NAV_ITEMS.map((item) => ({
                  ...item,
                  label: OFFICER_NAV_KEY_BY_PATH[item.path]
                    ? t(OFFICER_NAV_KEY_BY_PATH[item.path])
                    : item.label,
                }))
            ).map((item) => (
              <li key={item.path}>
                <SidebarLink
                  item={item}
                  collapsed={isCompact}
                  onNavigate={onCloseMobile}
                />
              </li>
            ))}
          </ul>
        </nav>

        {/* Bottom Settings & Workspace Profile */}
        <div
          className="px-3 py-3 flex flex-col gap-2"
          style={{ borderTop: '1px solid var(--color-hairline)' }}
        >
          {(auth?.user === undefined || auth?.user === null || auth.user.role === 'admin') && (
            <SidebarLink
              item={{ ...SETTINGS_NAV_ITEM, label: t('sidebar.settings') }}
              collapsed={isCompact}
              onNavigate={onCloseMobile}
            />
          )}

          <div
            className="flex items-center gap-3 px-2 py-2"
            style={{
              minHeight: 'var(--target-min-height)',
              justifyContent: isCompact ? 'center' : 'flex-start',
              borderRadius: 'var(--radius-xs)',
            }}
          >
            <div
              aria-hidden="true"
              className="flex items-center justify-center shrink-0"
              style={{
                width: '34px',
                height: '34px',
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                color: 'var(--color-muted)',
              }}
            >
              <User size={16} strokeWidth={1.75} />
            </div>
            {!isCompact && (
              <div className="min-w-0 flex-1">
                <p
                  className="type-body-sm m-0 truncate"
                  style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                >
                  {auth?.user ? auth.user.full_name : t('sidebar.roleOfficer')}
                </p>
                <p
                  className="type-body-xs m-0 truncate"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {auth?.user
                    ? auth.user.role === 'admin'
                      ? t('sidebar.roleAdmin')
                      : t('sidebar.roleOfficer')
                    : t('sidebar.roleOfficer')}
                </p>
              </div>
            )}
          </div>
          {auth?.user && (
            <button
              type="button"
              aria-label={t('nav.signOut')}
              title={isCompact ? t('nav.signOut') : undefined}
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 type-body-xs cursor-pointer rounded-lg hover:bg-[var(--color-surface)]"
              style={{
                minHeight: '34px',
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                color: 'var(--color-ink)',
                fontWeight: 500,
              }}
            >
              <LogOut className="shrink-0" size={15} strokeWidth={1.75} aria-hidden="true" />
              {!isCompact && t('nav.signOut')}
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside
        className="hidden lg:block lg:h-screen shrink-0"
        style={{
          width: desktopWidth,
          transition: 'width 180ms ease',
        }}
      >
        <div
          className="fixed top-0 left-0 bottom-0 z-20"
          style={{
            width: desktopWidth,
            transition: 'width 180ms ease',
          }}
        >
          {sidebarContent(false)}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0"
            style={{ backgroundColor: 'var(--color-overlay)' }}
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            className="relative z-10 h-full"
            style={{ width: 'var(--sidebar-width)' }}
          >
            {sidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  )
}
