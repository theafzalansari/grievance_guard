import { PanelLeftClose, PanelLeftOpen, ShieldCheck, X } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { PRIMARY_NAV_ITEMS, SETTINGS_NAV_ITEM, type NavItem } from '../routes/navigation'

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
      end={item.path === '/'}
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
              color: isActive ? 'var(--color-primary)' : 'var(--color-muted)',
              flexShrink: 0,
            }}
          />
          {!collapsed && <span className="truncate">{item.label}</span>}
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
        <div
          className="flex items-center justify-between px-4"
          style={{
            minHeight: 'var(--header-height)',
            borderBottom: '1px solid var(--color-hairline)',
          }}
        >
          {!isCompact && (
            <NavLink
              to="/"
              onClick={onCloseMobile}
              className="flex items-center gap-2.5 no-underline hover:no-underline"
              style={{
                minHeight: 'var(--target-min-height)',
                color: 'var(--color-ink)',
              }}
            >
              <span
                className="flex items-center justify-center"
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: 'var(--radius-xs)',
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-on-primary)',
                  flexShrink: 0,
                }}
              >
                <ShieldCheck size={18} strokeWidth={1.85} aria-hidden="true" />
              </span>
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
          )}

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
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="inline-flex items-center justify-center cursor-pointer mx-auto"
              style={{
                minWidth: 'var(--target-min-height)',
                minHeight: 'var(--target-min-height)',
                borderRadius: 'var(--radius-xs)',
                color: 'var(--color-muted)',
                backgroundColor: 'transparent',
                border: 'none',
                marginLeft: isCompact ? 'auto' : undefined,
                marginRight: isCompact ? 'auto' : '0px',
              }}
            >
              {collapsed ? (
                <PanelLeftOpen size={18} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <PanelLeftClose size={18} strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          )}
        </div>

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
              Operations
            </p>
          )}
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {PRIMARY_NAV_ITEMS.map((item) => (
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

        {/* Bottom Settings & User Profile */}
        <div
          className="px-3 py-3 flex flex-col gap-2"
          style={{ borderTop: '1px solid var(--color-hairline)' }}
        >
          <SidebarLink
            item={SETTINGS_NAV_ITEM}
            collapsed={isCompact}
            onNavigate={onCloseMobile}
          />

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
                color: 'var(--color-ink)',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              AD
            </div>
            {!isCompact && (
              <div className="min-w-0">
                <p
                  className="type-body-sm m-0 truncate"
                  style={{ color: 'var(--color-ink)', fontWeight: 600 }}
                >
                  A. Deshmukh
                </p>
                <p
                  className="type-body-xs m-0 truncate"
                  style={{ color: 'var(--color-muted)' }}
                >
                  Nodal Officer · Demo
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside
        className="hidden lg:block shrink-0"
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
        <div className="fixed inset-0 z-30 flex lg:hidden">
          <div
            className="fixed inset-0"
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.24)' }}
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
