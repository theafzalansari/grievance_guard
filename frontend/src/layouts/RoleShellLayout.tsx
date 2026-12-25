import { LogOut, Menu, X } from 'lucide-react'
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

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="flex min-h-screen" style={{ backgroundColor: 'var(--color-canvas)' }}>
      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:flex lg:w-64 lg:flex-col shrink-0"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderRight: '1px solid var(--color-hairline)',
        }}
      >
        <div
          className="flex items-center gap-2.5 px-5"
          style={{ minHeight: 'var(--header-height)', borderBottom: '1px solid var(--color-hairline)' }}
        >
          <Link to="/" className="flex items-center gap-2.5 no-underline hover:no-underline" style={{ color: 'var(--color-ink)' }}>
            <BrandLogo size={26} />
            <span className="type-heading-sm">GrievanceGuard</span>
          </Link>
        </div>

        <nav aria-label={`${title} navigation`} className="flex-1 px-3 py-4">
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {navItems.map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  className="flex items-center gap-3 px-3 no-underline hover:no-underline"
                  style={({ isActive }) => ({
                    minHeight: 'var(--target-min-height)',
                    borderRadius: 'var(--radius-xs)',
                    backgroundColor: isActive ? 'var(--color-canvas)' : 'transparent',
                    border: isActive ? '1px solid var(--color-hairline)' : '1px solid transparent',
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
        </nav>

        <div className="p-4" style={{ borderTop: '1px solid var(--color-hairline)' }}>
          {user && (
            <div className="mb-3">
              <p className="type-body-xs m-0 truncate" style={{ color: 'var(--color-ink)', fontWeight: 600 }}>
                {user.full_name}
              </p>
              <p className="type-body-xs m-0 truncate" style={{ color: 'var(--color-muted)' }}>
                {user.department_name || user.role.replace('_', ' ')}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 type-body-xs cursor-pointer rounded-lg hover:bg-[var(--color-surface)]"
            style={{
              minHeight: '36px',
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
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0"
            style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}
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
            <ul className="m-0 flex list-none flex-col gap-1 p-0 flex-1">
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
          className="sticky top-0 z-10"
          style={{ backgroundColor: 'var(--color-canvas)', borderBottom: '1px solid var(--color-hairline)' }}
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
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileOpen(true)}
                className="inline-flex lg:hidden items-center justify-center cursor-pointer"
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
                <h1 className="type-heading-md truncate">{title}</h1>
                <p className="type-body-xs m-0 truncate hidden sm:block" style={{ color: 'var(--color-muted)' }}>
                  {subtitle}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <LanguageSwitcher />
              <ThemeToggle />
              <NotificationBell />
              <Link
                to="/"
                className="type-body-xs px-3.5 py-1.5 rounded-lg no-underline hover:no-underline hover:bg-[var(--color-surface)]"
                style={{
                  minHeight: '36px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  backgroundColor: 'var(--color-canvas)',
                  border: '1px solid var(--color-hairline)',
                  color: 'var(--color-body)',
                  fontWeight: 500,
                }}
              >
                {t('nav.publicSite')}
              </Link>
            </div>
          </div>
        </header>

        <main className="flex-1" style={{ paddingTop: 'var(--space-xxl)', paddingBottom: 'var(--space-band)' }}>
          <Container>{children}</Container>
        </main>

        <Footer variant="compact" />
      </div>
      <StaffCopilot />
    </div>
  )
}
