import { LogOut, Menu, PanelLeftClose, PanelLeftOpen, User, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { Container, Footer } from '../components'
import { BrandLogo } from '../components/BrandLogo'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { NotificationBell } from '../components/NotificationBell'
import { StaffCopilot } from '../components/StaffCopilot'
import { ThemeToggle } from '../components/ThemeToggle'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { useSidebarCollapsed } from '../hooks/useSidebarCollapsed'

export interface RoleNavItem {
  label: string
  path: string
  icon: ReactNode
}

interface RoleShellLayoutProps {
  title: string
  subtitle: string
  navItems: readonly RoleNavItem[]
  children: ReactNode
}

export function RoleShellLayout({ title, subtitle, navItems, children }: RoleShellLayoutProps) {
  const { user, logout } = useAuth()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, toggleCollapsed] = useSidebarCollapsed()

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="gg-portal flex min-h-screen tabular-nums" style={{ backgroundColor: 'var(--color-canvas)' }}>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:sticky lg:top-0 lg:h-screen lg:flex ${collapsed ? 'lg:w-16' : 'lg:w-64'} lg:flex-col shrink-0 transition-[width] duration-200 ease-out`}
        style={{
          backgroundColor: 'var(--color-surface)',
          borderRight: '1px solid var(--color-hairline)',
        }}
      >
        <div
          className={`flex items-center ${collapsed ? 'flex-col justify-center gap-1 px-1 py-2' : 'justify-between px-5'}`}
          style={{ minHeight: 'var(--header-height)', borderBottom: '1px solid var(--color-hairline)' }}
        >
          <Link
            to="/"
            aria-label={collapsed ? 'GrievanceGuard home' : undefined}
            className="flex items-center gap-2.5 no-underline hover:no-underline"
            style={{ color: 'var(--color-ink)', minHeight: '32px' }}
          >
            <BrandLogo size={collapsed ? 24 : 26} />
            {!collapsed && <span className="type-heading-sm">GrievanceGuard</span>}
          </Link>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center cursor-pointer rounded-lg transition-colors hover:bg-[var(--color-canvas)] focus-visible:outline-2 focus-visible:outline-[var(--color-link)]"
            style={{
              color: 'var(--color-muted)',
              backgroundColor: 'transparent',
              border: 'none',
            }}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={18} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>

        <nav aria-label={`${title} navigation`} className="flex-1 overflow-y-auto px-3 py-4">
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {navItems.map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  title={collapsed ? item.label : undefined}
                  className={`flex items-center no-underline hover:no-underline ${collapsed ? 'justify-center px-0' : 'gap-3 px-3'}`}
                  style={({ isActive }) => ({
                    minHeight: 'var(--target-min-height)',
                    borderRadius: 'var(--radius-xs)',
                    backgroundColor: isActive ? 'var(--color-canvas)' : 'transparent',
                    border: isActive ? '1px solid var(--color-hairline)' : '1px solid transparent',
                    borderLeft: isActive && !collapsed ? '3px solid var(--color-link)' : '3px solid transparent',
                    color: isActive ? 'var(--color-ink)' : 'var(--color-body)',
                    fontWeight: isActive ? 600 : 400,
                    fontSize: 'var(--text-body-sm-size)',
                  })}
                >
                  {item.icon}
                  {!collapsed && <span className="min-w-0 py-2 leading-snug">{item.label}</span>}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div
          className={collapsed ? 'p-2 flex flex-col items-center gap-2' : 'p-4'}
          style={{ borderTop: '1px solid var(--color-hairline)' }}
        >
          {user &&
            (collapsed ? (
              <div
                title={user.full_name}
                aria-hidden="true"
                className="flex h-9 w-9 items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--color-canvas)',
                  border: '1px solid var(--color-hairline)',
                  color: 'var(--color-muted)',
                }}
              >
                <User size={16} strokeWidth={1.75} />
              </div>
            ) : (
              <div className="mb-3">
                <p className="type-body-xs m-0 truncate" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                  {user.full_name}
                </p>
                <p className="type-body-xs m-0 truncate" style={{ color: 'var(--color-muted)' }}>
                  {user.department_name || user.role.replace('_', ' ')}
                </p>
              </div>
            ))}
          <button
            type="button"
            onClick={handleLogout}
            aria-label={collapsed ? t('nav.signOut') : undefined}
            title={collapsed ? t('nav.signOut') : undefined}
            className={
              collapsed
                ? 'inline-flex h-8 w-8 items-center justify-center cursor-pointer rounded-lg hover:bg-[var(--color-surface)]'
                : 'w-full inline-flex items-center justify-center gap-2 px-3 py-2 type-body-xs cursor-pointer rounded-lg hover:bg-[var(--color-surface)]'
            }
            style={{
              minHeight: collapsed ? '32px' : '36px',
              backgroundColor: 'var(--color-canvas)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-ink)',
              fontWeight: 500,
            }}
          >
            <LogOut size={collapsed ? 15 : 14} strokeWidth={1.75} aria-hidden="true" />
            {!collapsed && t('nav.signOut')}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0"
            style={{ backgroundColor: 'var(--color-overlay)' }}
            onClick={() => setMobileOpen(false)}
          />
          <div
            className="relative z-10 flex w-64 flex-col p-4"
            style={{ backgroundColor: 'var(--color-surface)', borderRight: '1px solid var(--color-hairline)' }}
          >
            <div className="flex items-center justify-between mb-4">
              <span className="type-heading-sm">GrievanceGuard</span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 cursor-pointer"
                style={{ backgroundColor: 'transparent', border: 'none', color: 'var(--color-ink)' }}
              >
                <X size={18} />
              </button>
            </div>
            <ul className="m-0 flex list-none flex-col gap-1 p-0 flex-1 overflow-y-auto">
              {navItems.map((item) => (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 px-3 no-underline hover:no-underline"
                    style={({ isActive }) => ({
                      minHeight: 'var(--target-min-height)',
                      borderRadius: 'var(--radius-xs)',
                      backgroundColor: isActive ? 'var(--color-canvas)' : 'transparent',
                      color: isActive ? 'var(--color-primary)' : 'var(--color-body)',
                      fontWeight: isActive ? 600 : 400,
                      fontSize: 'var(--text-body-sm-size)',
                    })}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-4 inline-flex items-center justify-center gap-2 px-3 py-2 type-body-xs cursor-pointer rounded-lg hover:bg-[var(--color-surface)]"
              style={{
                backgroundColor: 'var(--color-canvas)',
                border: '1px solid var(--color-hairline)',
                color: 'var(--color-ink)',
                fontWeight: 500,
              }}
            >
              <LogOut size={14} strokeWidth={1.75} aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="gg-workspace-header sticky top-0 z-35"
          style={{ backgroundColor: 'var(--color-canvas)', borderBottom: '1px solid var(--color-hairline)' }}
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
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileOpen(true)}
                className="inline-flex lg:hidden shrink-0 items-center justify-center cursor-pointer"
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
                <h1 className="type-heading-md">{title}</h1>
                <p className="type-body-xs m-0 hidden sm:block" style={{ color: 'var(--color-muted)' }}>
                  {subtitle}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <LanguageSwitcher />
              <ThemeToggle />
              <NotificationBell />
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0" style={{ paddingTop: 'var(--space-xxl)', paddingBottom: 'var(--space-band)' }}>
          <Container>
            <div className="gg-animate-enter min-w-0">{children}</div>
          </Container>
        </main>

        <Footer variant="compact" />
      </div>
      <StaffCopilot />
    </div>
  )
}
